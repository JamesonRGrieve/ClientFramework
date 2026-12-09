// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, RateLimitError, StaleWriteError, ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  certificateOf,
  FORBIDDEN_DETAIL,
  ISSUING_CA_FINGERPRINT,
  LAPTOP_ID,
  MAX_ISSUANCES_PER_DAY,
  OLD_PHONE_ID,
  TEST_CERTIFICATE,
  TEST_CSR,
  TEST_KEY,
  x509Fixture,
  x509Handlers,
  type X509Store,
} from './x509.mocks';
import {
  authorityLinks,
  generateAuthority,
  importAuthority,
  issueCertificate,
  MAX_PEM_CHARS,
  type NewAuthority,
  pemProblem,
  revokeCertificate,
  x509Problem,
} from './x509Api';

const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
const OLD = '2026-01-01T00:00:00';

const serve = (store: X509Store): ZephyrexClient => {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(x509Handlers(store))));
  return new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
};

describe('x509Api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('issues a certificate for a CSR, with the CA certificate to chain it to', async () => {
    const store = x509Fixture();
    const issued = await issueCertificate(serve(store), TEST_CSR, 7);
    expect(issued.chain_pem).toBe(TEST_CERTIFICATE);
    expect(store.certificates).toContainEqual(issued.certificate);
  });

  it('says how many a day once the cap is reached', async () => {
    const client = serve({ ...x509Fixture(), issuedToday: MAX_ISSUANCES_PER_DAY });
    const refusal = issueCertificate(client, TEST_CSR);
    await expect(refusal).rejects.toBeInstanceOf(RateLimitError);
    await expect(refusal.catch((error: unknown) => x509Problem(error, 'x'))).resolves.toBe(
      'At most 10 certificates are issued per user per day',
    );
  });

  it('revokes a certificate as loaded, with the reason given', async () => {
    const store = x509Fixture();
    const revoked = await revokeCertificate(serve(store), certificateOf(store, LAPTOP_ID), 'key_compromise');
    expect(revoked).toMatchObject({ is_revoked: true, revocation_reason: 'key_compromise' });
    expect(certificateOf(store, LAPTOP_ID).is_revoked).toBe(true);
  });

  it('refuses a revocation of a certificate that changed since it was loaded', async () => {
    const store = x509Fixture();
    const stale = { ...certificateOf(store, LAPTOP_ID), updated_at: OLD };
    await expect(revokeCertificate(serve(store), stale, 'superseded')).rejects.toBeInstanceOf(StaleWriteError);
    expect(certificateOf(store, LAPTOP_ID).is_revoked).toBe(false);
  });

  it('says a revoked certificate is already revoked', async () => {
    const store = x509Fixture();
    await expect(revokeCertificate(serve(store), certificateOf(store, OLD_PHONE_ID), 'superseded')).rejects.toMatchObject({
      detail: 'It is already revoked',
    });
  });

  it('generates and imports CAs for ROOT', async () => {
    const store = x509Fixture();
    const client = serve(store);
    const made = await generateAuthority(client, {
      name: 'Lab CA',
      common_name: 'Lab',
      key_type: 'ec-p256',
      lifetime_days: 365,
    });
    expect(made).toMatchObject({ name: 'Lab CA', subject_dn: 'CN=Lab' });
    expect(made).not.toHaveProperty('key_pem');
    const brought = await importAuthority(client, { name: 'Old CA', certificate_pem: TEST_CERTIFICATE, key_pem: TEST_KEY });
    expect(store.authorities.map((ca) => ca.name)).toEqual(['Example CA', 'Retired CA', 'Lab CA', brought.name]);
  });

  it('refuses a CA change from anyone but ROOT, in the server’s words', async () => {
    const client = serve({ ...x509Fixture(), root: false });
    const mine: NewAuthority = { name: 'Mine', common_name: 'Mine', key_type: 'ec-p384', lifetime_days: 1 };
    await expect(generateAuthority(client, mine)).rejects.toMatchObject({
      status: HTTP_FORBIDDEN,
      detail: FORBIDDEN_DETAIL,
    });
  });

  it('links a CA’s certificate and revocation list by its fingerprint', () => {
    const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
    const issuing = x509Fixture().authorities[0];
    if (issuing === undefined) {
      throw new Error('The fixture has an issuing CA');
    }
    const links = authorityLinks(client, issuing);
    expect(links.certificate).toBe(`${testConfig.server.baseUrl}/v1/x509_provider/ca/${ISSUING_CA_FINGERPRINT}`);
    expect(links.crl).toBe(`${testConfig.server.baseUrl}/v1/x509_provider/crl/${ISSUING_CA_FINGERPRINT}`);
  });

  it('checks a PEM is one block of the kind named, and not too long', () => {
    expect(pemProblem(TEST_CSR, 'CERTIFICATE REQUEST', 'request')).toBeNull();
    expect(pemProblem(TEST_KEY, 'PRIVATE KEY', 'key')).toBeNull();
    expect(pemProblem(TEST_CERTIFICATE, 'CERTIFICATE REQUEST', 'request')).toBe(
      'Paste the request as PEM (-----BEGIN CERTIFICATE REQUEST-----).',
    );
    expect(pemProblem('not a pem', 'CERTIFICATE', 'certificate')).toBe(
      'Paste the certificate as PEM (-----BEGIN CERTIFICATE-----).',
    );
    expect(pemProblem('x'.repeat(MAX_PEM_CHARS + 1), 'CERTIFICATE', 'certificate')).toBe(
      'The certificate is longer than 65536 characters.',
    );
  });

  it('words other failures by their message, and anything else by the fallback', () => {
    expect(x509Problem(new ApiError(HTTP_SERVER_ERROR, JSON.stringify({ detail: 'boom' })), 'x')).not.toBe('x');
    expect(x509Problem(new ApiError(HTTP_TOO_MANY, JSON.stringify({ detail: 'slow down' })), 'x')).toBe('slow down');
    expect(x509Problem(new RateLimitError(0, JSON.stringify({ detail: 'slow down' })), 'x')).toBe('slow down');
    expect(x509Problem(new Error('offline'), 'x')).toBe('offline');
    expect(x509Problem('odd', 'x')).toBe('x');
  });
});
