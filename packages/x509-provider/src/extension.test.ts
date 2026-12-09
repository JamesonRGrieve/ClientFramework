// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { x509ProviderExtension as registered } from 'zephyrex/extensions';
import { Authorities } from './Authorities';
import { ClientCertificates } from './ClientCertificates';
import { x509ProviderExtension } from './extension';

describe('x509ProviderExtension', () => {
  it('is the registered x509_provider extension, with the certificates tab and a ROOT-only authorities tab', () => {
    expect(x509ProviderExtension).toMatchObject({ name: registered.name, displayName: registered.displayName });
    expect(x509ProviderExtension.managementTabs).toEqual([
      expect.objectContaining({ id: 'client-certificates', label: 'Client certificates', component: ClientCertificates }),
      expect.objectContaining({
        id: 'certificate-authorities',
        label: 'Certificate authorities',
        component: Authorities,
        requireRole: 'root',
      }),
    ]);
    expect(x509ProviderExtension.managementTabs?.[0]).not.toHaveProperty('requireRole');
  });
});
