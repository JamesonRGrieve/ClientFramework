// SPDX-License-Identifier: AGPL-3.0-or-later
// The server's x509_provider (this server as an internal certificate authority), as a user and its
// operator meet it: client certificates issued from the user's own CSR, revoked but never edited, and
// the CAs that sign them, which only ROOT generates or imports. A CA's key never leaves the server.
import useSWR, { type SWRResponse } from 'swr';
import { ApiError, RateLimitError, useClient, useList, useProtectedKey, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const X509_ENDPOINT = '/v1/x509_provider';
export const CERTIFICATE_ENDPOINT = `${X509_ENDPOINT}/certificate`;
export const AUTHORITIES_ENDPOINT = `${X509_ENDPOINT}/ca`;

/** The server's caps (BLL_X509Provider, CertificateAuthority). */
const CHARS_PER_KIB = 1024;
const MAX_PEM_KIB = 64;
export const MAX_PEM_CHARS = MAX_PEM_KIB * CHARS_PER_KIB;
export const MAX_NAME_LENGTH = 255;
export const DEFAULT_CA_LIFETIME_DAYS = 3650;
export const MAX_CA_LIFETIME_DAYS = 7300;

/** The CA key types the server generates; the first is its default. */
export const KEY_TYPES = ['ec-p384', 'ec-p256', 'rsa-3072', 'rsa-4096'] as const;
export type KeyType = (typeof KEY_TYPES)[number];

/** The CRL reasons a revocation may give. */
export const REVOCATION_REASONS = [
  'unspecified',
  'key_compromise',
  'affiliation_changed',
  'superseded',
  'cessation_of_operation',
  'privilege_withdrawn',
] as const;
export type RevocationReason = (typeof REVOCATION_REASONS)[number];

/** Each reason in plain words. */
export const REVOCATION_REASON_LABELS: Readonly<Record<RevocationReason, string>> = {
  unspecified: 'No reason given',
  key_compromise: 'The key was exposed',
  affiliation_changed: 'My affiliation changed',
  superseded: 'Replaced by a new certificate',
  cessation_of_operation: 'No longer used',
  privilege_withdrawn: 'Access withdrawn',
};

const optionalText = z.string().nullable().optional();

/** An issued client certificate, as the server answers it. */
export const CertificateSchema = z.object({
  id: z.string(),
  user_id: optionalText,
  subject_dn: z.string(),
  serial_number: z.string(),
  fingerprint_sha256: z.string(),
  ca_fingerprint_sha256: z.string(),
  not_before: z.string(),
  not_after: z.string(),
  certificate_pem: z.string(),
  is_revoked: z.boolean(),
  revoked_at: optionalText,
  revocation_reason: optionalText,
  // The row's version, sent back as If-Match on a revocation.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Certificate = z.infer<typeof CertificateSchema>;

/** What an issue answers: the certificate, and the CA's own certificate to chain it to. */
export const IssuedSchema = z.object({ certificate: CertificateSchema, chain_pem: z.string() });
export type Issued = z.infer<typeof IssuedSchema>;

/** A CA as anyone may see it: never its key. */
export const AuthoritySchema = z.object({
  id: optionalText,
  name: z.string(),
  fingerprint_sha256: z.string(),
  subject_dn: z.string(),
  not_before: z.string(),
  not_after: z.string(),
  certificate_pem: z.string(),
  enabled: z.boolean(),
  active: z.boolean(),
});
export type Authority = z.infer<typeof AuthoritySchema>;

const AuthorityListSchema = z.object({ authorities: z.array(AuthoritySchema) });

/** A new CA's fields. A type: it is sent as a JSON body. */
export type NewAuthority = { name: string; common_name: string; key_type: KeyType; lifetime_days: number };
/** An existing CA brought in: its certificate and key (PEM), and the key's passphrase when it is encrypted. */
export type ImportedAuthority = { name: string; certificate_pem: string; key_pem: string; key_passphrase?: string };

const SINGLE = 'x509_issued_certificate';
const PLURAL = 'x509_issued_certificates';

const certificatePath = (id: string): string => `${CERTIFICATE_ENDPOINT}/${encodeURIComponent(id)}`;

const newestFirst = (a: Certificate, b: Certificate): number => b.not_before.localeCompare(a.not_before);

/** The certificates issued to the user (to ROOT: everyone's), newest first. */
export function useCertificates(): SWRResponse<Certificate[], Error> {
  return useList(CERTIFICATE_ENDPOINT, PLURAL, CertificateSchema, { sort: newestFirst });
}

/** The CAs, the issuing one first. */
export function useAuthorities(): SWRResponse<Authority[], Error> {
  const client = useClient();
  return useSWR<Authority[], Error>(useProtectedKey(AUTHORITIES_ENDPOINT), async () =>
    AuthorityListSchema.parse(await client.get(AUTHORITIES_ENDPOINT)).authorities.toSorted(
      (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
    ),
  );
}

/** A certificate for the user's CSR, at most `lifetimeDays` long (the server's policy when not given). */
export async function issueCertificate(client: ZephyrexClient, csrPem: string, lifetimeDays?: number): Promise<Issued> {
  const body = lifetimeDays === undefined ? { csr_pem: csrPem } : { csr_pem: csrPem, lifetime_days: lifetimeDays };
  return IssuedSchema.parse(await client.post(`${CERTIFICATE_ENDPOINT}/issue`, body));
}

/** Revokes a certificate, guarded by it as loaded: the CRL lists it from then on. */
export async function revokeCertificate(
  client: ZephyrexClient,
  seen: Certificate,
  reason: RevocationReason,
): Promise<Certificate> {
  return CertificateSchema.parse(await client.postGuarded(`${certificatePath(seen.id)}/revoke`, { reason }, seen));
}

/** Generates a CA on the server (ROOT only): its key is made and kept there. */
export async function generateAuthority(client: ZephyrexClient, fields: NewAuthority): Promise<Authority> {
  return AuthoritySchema.parse(await client.post(`${AUTHORITIES_ENDPOINT}/generate`, fields));
}

/** Imports an existing CA (ROOT only). The key is sent once and never shown again. */
export async function importAuthority(client: ZephyrexClient, fields: ImportedAuthority): Promise<Authority> {
  return AuthoritySchema.parse(await client.post(`${AUTHORITIES_ENDPOINT}/import`, fields));
}

/** Where a CA's certificate (DER) and its CRL are published, for a download link. */
export function authorityLinks(client: ZephyrexClient, authority: Authority): { certificate: string; crl: string } {
  const fingerprint = encodeURIComponent(authority.fingerprint_sha256);
  return {
    certificate: client.url(`${AUTHORITIES_ENDPOINT}/${fingerprint}`),
    crl: client.url(`${X509_ENDPOINT}/crl/${fingerprint}`),
  };
}

const PEM_BLOCK = /^-----BEGIN ([A-Z0-9 ]+)-----\r?\n[\s\S]+?\r?\n-----END \1-----\s*$/;

/** What is wrong with a PEM before it is sent, naming `what` it should be: null when nothing. */
export function pemProblem(pem: string, kind: string, what: string): string | null {
  const trimmed = pem.trim();
  if (trimmed.length > MAX_PEM_CHARS) {
    return `The ${what} is longer than ${String(MAX_PEM_CHARS)} characters.`;
  }
  const match = PEM_BLOCK.exec(trimmed);
  return match?.[1]?.endsWith(kind) === true ? null : `Paste the ${what} as PEM (-----BEGIN ${kind}-----).`;
}

/** A date as the user reads it. */
export const dateOf = (iso: string): string => new Date(iso).toLocaleDateString();

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const HTTP_UNAVAILABLE = 503;

/**
 * Why a request failed, in plain words: the server's own reason where it gives one, a rate limit's too
 * (the client retries a 429 itself, then refuses with the body the server sent last).
 */
export function x509Problem<E>(error: E, fallback: string): string {
  if (error instanceof RateLimitError) {
    return new ApiError(HTTP_TOO_MANY, error.body).detail;
  }
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : fallback;
  }
  switch (error.status) {
    case HTTP_BAD_REQUEST:
    case HTTP_FORBIDDEN:
    case HTTP_NOT_FOUND:
    case HTTP_CONFLICT:
    case HTTP_TOO_MANY:
    case HTTP_UNAVAILABLE: {
      return error.detail;
    }
    default: {
      return error.message;
    }
  }
}
