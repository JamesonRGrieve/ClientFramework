// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/x509-provider', () => {
  it('publishes the certificates and authorities tabs, their API and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'AUTHORITIES_ENDPOINT',
        'Authorities',
        'AuthoritySchema',
        'CERTIFICATE_ENDPOINT',
        'CHANGED',
        'CertificateSchema',
        'ClientCertificates',
        'DEFAULT_CA_LIFETIME_DAYS',
        'IssuedSchema',
        'KEY_TYPES',
        'MAX_CA_LIFETIME_DAYS',
        'MAX_NAME_LENGTH',
        'MAX_PEM_CHARS',
        'REVOCATION_REASONS',
        'REVOCATION_REASON_LABELS',
        'X509_ENDPOINT',
        'authorityLinks',
        'dateOf',
        'generateAuthority',
        'importAuthority',
        'issueCertificate',
        'pemProblem',
        'revokeCertificate',
        'useAuthorities',
        'useCertificates',
        'x509Problem',
        'x509ProviderExtension',
      ].sort(),
    );
    expect(published.CERTIFICATE_ENDPOINT).toBe('/v1/x509_provider/certificate');
    expect(published.AUTHORITIES_ENDPOINT).toBe('/v1/x509_provider/ca');
  });
});
