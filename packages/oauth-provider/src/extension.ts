// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { oauthProviderExtension as registered } from 'zephyrex/extensions';
import { ConnectedApps } from './ConnectedApps';
import { CONSENT_PATH, ConsentPage } from './ConsentPage';

const CONNECTED_APPS_PRIORITY = 35;

/**
 * The oauth_provider client extension with its consent page mounted at `consentPath`; the server's
 * OAUTH_PROVIDER_CONSENT_URL must name the same page, on the app's own origin. The page is private:
 * the middleware sends a signed-out visitor to sign in and back, request_id and all.
 */
export function oauthProviderExtensionAt(consentPath: string): ZephyrexClientExtension {
  // Spread in, so it type-checks before zephyrex declares privateRoutes as well as after.
  const privateRoutes = { privateRoutes: [consentPath] };
  return {
    ...registered,
    ...privateRoutes,
    pages: [{ path: consentPath, component: ConsentPage }],
    managementTabs: [
      { id: 'connected-apps', label: 'Connected apps', component: ConnectedApps, priority: CONNECTED_APPS_PRIORITY },
    ],
  };
}

/** The oauth_provider client extension, for an app's `extensions`: the consent page at /oauth/consent and the connected apps. */
export const oauthProviderExtension: ZephyrexClientExtension = oauthProviderExtensionAt(CONSENT_PATH);
