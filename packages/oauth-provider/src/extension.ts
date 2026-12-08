// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { oauthProviderExtension as registered } from 'zephyrex/extensions';
import { ConnectedApps } from './ConnectedApps';
import { CONSENT_PATH, ConsentPage } from './ConsentPage';
import { OauthApps } from './OauthApps';
import { SigningKeys } from './SigningKeys';

const CONNECTED_APPS_PRIORITY = 35;
const OAUTH_APPS_PRIORITY = 36;
const SIGNING_KEYS_PRIORITY = 37;

/**
 * The oauth_provider client extension with its consent page mounted at `consentPath`; the server's
 * OAUTH_PROVIDER_CONSENT_URL must name the same page, on the app's own origin. The page is private:
 * the middleware sends a signed-out visitor to sign in and back, request_id and all.
 */
export function oauthProviderExtensionAt(consentPath: string): ZephyrexClientExtension {
  return {
    ...registered,
    privateRoutes: [consentPath],
    pages: [{ path: consentPath, component: ConsentPage }],
    managementTabs: [
      { id: 'connected-apps', label: 'Connected apps', component: ConnectedApps, priority: CONNECTED_APPS_PRIORITY },
      { id: 'oauth-apps', label: 'Your OAuth apps', component: OauthApps, priority: OAUTH_APPS_PRIORITY },
      {
        id: 'oauth-signing-keys',
        label: 'ID token signing keys',
        component: SigningKeys,
        requireRole: 'root',
        priority: SIGNING_KEYS_PRIORITY,
      },
    ],
  };
}

/**
 * The oauth_provider client extension, for an app's `extensions`: the consent page at /oauth/consent,
 * the connected apps, the user's own OAuth apps, and (for ROOT) the signing keys.
 */
export const oauthProviderExtension: ZephyrexClientExtension = oauthProviderExtensionAt(CONSENT_PATH);
