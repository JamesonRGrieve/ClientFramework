// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's x509_provider extension (this server as an internal certificate
// authority): the user's client certificates, and the operator's certificate authorities.
export { Authorities } from './Authorities';
export { CHANGED, ClientCertificates } from './ClientCertificates';
export { x509ProviderExtension } from './extension';
export {
  AUTHORITIES_ENDPOINT,
  AuthoritySchema,
  authorityLinks,
  CERTIFICATE_ENDPOINT,
  CertificateSchema,
  DEFAULT_CA_LIFETIME_DAYS,
  dateOf,
  generateAuthority,
  IssuedSchema,
  importAuthority,
  issueCertificate,
  KEY_TYPES,
  MAX_CA_LIFETIME_DAYS,
  MAX_NAME_LENGTH,
  MAX_PEM_CHARS,
  pemProblem,
  REVOCATION_REASON_LABELS,
  REVOCATION_REASONS,
  revokeCertificate,
  useAuthorities,
  useCertificates,
  X509_ENDPOINT,
  x509Problem,
} from './x509Api';
export type {
  Authority,
  Certificate,
  ImportedAuthority,
  Issued,
  KeyType,
  NewAuthority,
  RevocationReason,
} from './x509Api';
