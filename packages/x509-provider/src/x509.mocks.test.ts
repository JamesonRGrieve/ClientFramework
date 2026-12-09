// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  certificateOf,
  emptyX509Store,
  FIXTURE_VERSION,
  FORBIDDEN_DETAIL,
  LAPTOP_ID,
  TEST_CSR,
  x509Fixture,
  x509Handlers,
} from './x509.mocks';

const BASE = 'http://localhost:1996';
const X509 = `${BASE}/v1/x509_provider`;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_PRECONDITION_REQUIRED = 428;
const LOADED = `"${FIXTURE_VERSION}"`;

const post = (body: object, ifMatch?: string): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: ifMatch === undefined ? {} : { 'If-Match': ifMatch },
});

describe('x509Handlers', () => {
  it('lists the CAs and the certificates', async () => {
    const answer = fetchFrom(x509Handlers(x509Fixture()));
    const authorities = await answer(`${X509}/ca`);
    expect(await authorities.json()).toMatchObject({ authorities: [{ name: 'Example CA', active: true }, {}] });
    const certificates = await answer(`${X509}/certificate`);
    expect(certificates.status).toBe(HTTP_OK);
    expect(await certificates.json()).toMatchObject({ x509_issued_certificates: [{}, {}] });
  });

  it('issues for a PEM CSR and refuses anything else', async () => {
    const store = emptyX509Store();
    const answer = fetchFrom(x509Handlers(store));
    expect((await answer(`${X509}/certificate/issue`, post({ csr_pem: TEST_CSR }))).status).toBe(HTTP_OK);
    expect((await answer(`${X509}/certificate/issue`, post({ csr_pem: 'nope' }))).status).toBe(HTTP_BAD_REQUEST);
    expect(store.issuedToday).toBe(1);
    expect(store.certificates).toHaveLength(1);
  });

  it('holds a revocation to the version it names', async () => {
    const store = x509Fixture();
    const answer = fetchFrom(x509Handlers(store));
    const path = `${X509}/certificate/${LAPTOP_ID}/revoke`;
    expect((await answer(path, post({ reason: 'superseded' }))).status).toBe(HTTP_PRECONDITION_REQUIRED);
    expect((await answer(path, post({ reason: 'superseded' }, LOADED))).status).toBe(HTTP_OK);
    expect(certificateOf(store, LAPTOP_ID).revocation_reason).toBe('superseded');
  });

  it('refuses a CA change from anyone but ROOT', async () => {
    const store = { ...x509Fixture(), root: false };
    const answer = fetchFrom(x509Handlers(store));
    const refused = await answer(`${X509}/ca/generate`, post({ name: 'Mine', common_name: 'Mine' }));
    expect(refused.status).toBe(HTTP_FORBIDDEN);
    expect(await refused.json()).toEqual({ detail: FORBIDDEN_DETAIL });
    expect(store.authorities).toHaveLength(2);
  });

  it('names a missing fixture certificate as a mistake', () => {
    expect(() => certificateOf(x509Fixture(), 'nope')).toThrow('No certificate nope in the fixture');
  });
});
