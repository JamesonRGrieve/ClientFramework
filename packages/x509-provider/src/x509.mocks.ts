// SPDX-License-Identifier: AGPL-3.0-or-later
// The x509_provider routes over a store, answered as the server answers them, for the tests and the
// stories: certificates issued from a CSR (at most ten a day), revoked once and held to their version,
// never edited; and the CAs, which anyone reads and only ROOT generates or imports.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { notFound, refuseStale, restTable, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  AUTHORITIES_ENDPOINT,
  type Authority,
  CERTIFICATE_ENDPOINT,
  type Certificate,
  CertificateSchema,
  REVOCATION_REASONS,
} from './x509Api';

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const FINGERPRINT_LENGTH = 64;
const SERIAL_LENGTH = 8;

export const FIXTURE_VERSION = '2026-11-02T09:00:00.000001';
export const MAX_ISSUANCES_PER_DAY = 10;
export const LAPTOP_ID = 'cert-laptop';
export const OLD_PHONE_ID = 'cert-old-phone';
export const LAPTOP_SUBJECT = 'CN=ada,O=Example';
export const FORBIDDEN_DETAIL = 'Certificate authorities are managed by the administrator';
export const ISSUING_CA_FINGERPRINT = 'a'.repeat(FINGERPRINT_LENGTH);
export const TEST_CSR = '-----BEGIN CERTIFICATE REQUEST-----\nMIIBcsr\n-----END CERTIFICATE REQUEST-----';
export const TEST_CERTIFICATE = '-----BEGIN CERTIFICATE-----\nMIIBcert\n-----END CERTIFICATE-----';
export const TEST_KEY = '-----BEGIN PRIVATE KEY-----\nMIIBkey\n-----END PRIVATE KEY-----';

export interface X509Store {
  certificates: Certificate[];
  authorities: Authority[];
  /** Whether the requester is the operator (ROOT): only ROOT generates or imports a CA. */
  root: boolean;
  /** How many certificates were issued in the last day. */
  issuedToday: number;
}

const certificate = (fields: Partial<Certificate> & Pick<Certificate, 'id' | 'subject_dn'>): Certificate => ({
  user_id: 'user-ada',
  serial_number: fields.id.replace(/\W/g, '').slice(0, SERIAL_LENGTH),
  fingerprint_sha256: 'b'.repeat(FINGERPRINT_LENGTH),
  ca_fingerprint_sha256: ISSUING_CA_FINGERPRINT,
  not_before: '2026-11-01T00:00:00Z',
  not_after: '2099-12-01T00:00:00Z',
  certificate_pem: TEST_CERTIFICATE,
  is_revoked: false,
  revoked_at: null,
  revocation_reason: null,
  created_at: FIXTURE_VERSION,
  updated_at: FIXTURE_VERSION,
  ...fields,
});

const authority = (fields: Partial<Authority> & Pick<Authority, 'name' | 'fingerprint_sha256'>): Authority => ({
  id: `ca-${fields.name.toLowerCase()}`,
  subject_dn: `CN=${fields.name}`,
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2036-01-01T00:00:00Z',
  certificate_pem: TEST_CERTIFICATE,
  enabled: true,
  active: false,
  ...fields,
});

/** Ada's laptop certificate, and an old phone's, revoked; the issuing CA and a retired one. */
export function x509Fixture(): X509Store {
  return {
    certificates: [
      certificate({ id: LAPTOP_ID, subject_dn: LAPTOP_SUBJECT }),
      certificate({
        id: OLD_PHONE_ID,
        subject_dn: 'CN=ada-phone,O=Example',
        not_before: '2026-10-01T00:00:00Z',
        is_revoked: true,
        revoked_at: '2026-10-20T00:00:00Z',
        revocation_reason: 'superseded',
      }),
    ],
    authorities: [
      authority({ name: 'Example CA', fingerprint_sha256: ISSUING_CA_FINGERPRINT, active: true }),
      authority({ name: 'Retired CA', fingerprint_sha256: 'c'.repeat(FINGERPRINT_LENGTH), enabled: false }),
    ],
    root: true,
    issuedToday: 0,
  };
}

export const emptyX509Store = (): X509Store => ({ ...x509Fixture(), certificates: [], authorities: [] });

/** The certificate `id` in `store`; a test naming one that isn't there is a mistake in it. */
export function certificateOf(store: X509Store, id: string): Certificate {
  const found = store.certificates.find((row) => row.id === id);
  if (found === undefined) {
    throw new Error(`No certificate ${id} in the fixture`);
  }
  return found;
}

/** The CA in `store` with `fingerprint`; a test asks only for one the fixture holds. */
export function authorityOf(store: X509Store, fingerprint: string): Authority {
  const found = store.authorities.find((row) => row.fingerprint_sha256 === fingerprint);
  if (found === undefined) {
    throw new Error(`No CA ${fingerprint} in the fixture`);
  }
  return found;
}

const IssueSchema = z.object({ csr_pem: z.string(), lifetime_days: z.number().optional() });
const RevokeSchema = z.object({ reason: z.enum(REVOCATION_REASONS) });
const NamedSchema = z.object({ name: z.string(), common_name: z.string().optional() });

/** The x509_provider routes over `store`. */
export function x509Handlers(store: X509Store): RequestHandler[] {
  const added = async (request: Request): Promise<Response> => {
    if (!store.root) {
      return HttpResponse.json({ detail: FORBIDDEN_DETAIL }, { status: HTTP_FORBIDDEN });
    }
    const sent = NamedSchema.parse(await request.json());
    const fingerprint = String(store.authorities.length + 1).padStart(FINGERPRINT_LENGTH, 'd');
    const made = authority({
      name: sent.name,
      fingerprint_sha256: fingerprint,
      subject_dn: `CN=${sent.common_name ?? sent.name}`,
    });
    store.authorities = [...store.authorities, made];
    return HttpResponse.json(made);
  };
  return [
    http.get(`*${AUTHORITIES_ENDPOINT}`, () => HttpResponse.json({ authorities: store.authorities })),
    http.post(`*${AUTHORITIES_ENDPOINT}/generate`, async ({ request }) => added(request)),
    http.post(`*${AUTHORITIES_ENDPOINT}/import`, async ({ request }) => added(request)),
    http.post(`*${CERTIFICATE_ENDPOINT}/issue`, async ({ request }) => {
      if (store.issuedToday >= MAX_ISSUANCES_PER_DAY) {
        return HttpResponse.json(
          { detail: `At most ${String(MAX_ISSUANCES_PER_DAY)} certificates are issued per user per day` },
          { status: HTTP_TOO_MANY },
        );
      }
      const sent = IssueSchema.parse(await request.json());
      if (!sent.csr_pem.includes('CERTIFICATE REQUEST')) {
        return HttpResponse.json({ detail: 'The CSR is not PEM' }, { status: HTTP_BAD_REQUEST });
      }
      store.issuedToday += 1;
      const issued = certificate({
        id: `cert-${String(store.issuedToday)}`,
        subject_dn: LAPTOP_SUBJECT,
        not_before: versionStamp(),
        created_at: versionStamp(),
        updated_at: versionStamp(),
      });
      store.certificates = [...store.certificates, issued];
      return HttpResponse.json({ certificate: issued, chain_pem: TEST_CERTIFICATE });
    }),
    http.post(`*${CERTIFICATE_ENDPOINT}/:id/revoke`, async ({ params: { id }, request }) => {
      const current = store.certificates.find((row) => row.id === id);
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      if (current.is_revoked) {
        return HttpResponse.json({ detail: 'It is already revoked' }, { status: HTTP_CONFLICT });
      }
      const { reason } = RevokeSchema.parse(await request.json());
      const revoked = CertificateSchema.parse({
        ...current,
        is_revoked: true,
        revoked_at: versionStamp(),
        revocation_reason: reason,
        updated_at: versionStamp(),
      });
      store.certificates = store.certificates.map((row) => (row.id === current.id ? revoked : row));
      return HttpResponse.json(revoked);
    }),
    ...restTable({
      rows: () => store.certificates,
      set: (rows) => {
        store.certificates = rows;
      },
      schema: CertificateSchema,
      endpoint: CERTIFICATE_ENDPOINT,
      single: 'x509_issued_certificate',
      plural: 'x509_issued_certificates',
      filters: [],
    }),
  ];
}
