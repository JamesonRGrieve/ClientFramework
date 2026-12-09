// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { x509ProviderExtension as registered } from 'zephyrex/extensions';
import { Authorities } from './Authorities';
import { ClientCertificates } from './ClientCertificates';

const CLIENT_CERTIFICATES_PRIORITY = 38;
const AUTHORITIES_PRIORITY = 39;

/**
 * The x509_provider client extension, for an app's `extensions`: the user's client certificates on
 * their account page, and (for ROOT) the certificate authorities that issue them.
 */
export const x509ProviderExtension: ZephyrexClientExtension = {
  ...registered,
  managementTabs: [
    {
      id: 'client-certificates',
      label: 'Client certificates',
      component: ClientCertificates,
      priority: CLIENT_CERTIFICATES_PRIORITY,
    },
    {
      id: 'certificate-authorities',
      label: 'Certificate authorities',
      component: Authorities,
      requireRole: 'root',
      priority: AUTHORITIES_PRIORITY,
    },
  ],
};
