// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { samlProviderExtension as registered } from 'zephyrex/extensions';
import { ServiceProvidersPage } from './ServiceProvidersPage';

/** Where the service providers page mounts in the app. */
export const SERVICE_PROVIDERS_PATH = '/saml/service-providers';

/**
 * The saml_provider client extension, for an app's `extensions`: the operator's service providers
 * page, and its menu entry, shown to ROOT only. The page is private, and the server refuses anyone
 * but ROOT.
 */
export const samlProviderExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [SERVICE_PROVIDERS_PATH],
  pages: [{ path: SERVICE_PROVIDERS_PATH, component: ServiceProvidersPage }],
  navItems: [{ title: 'SAML service providers', url: SERVICE_PROVIDERS_PATH, role: 'root' }],
};
