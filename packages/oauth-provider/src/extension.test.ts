// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { oauthProviderExtension as registered } from 'zephyrex/extensions';
import { ConnectedApps } from './ConnectedApps';
import { ConsentPage } from './ConsentPage';
import { oauthProviderExtension, oauthProviderExtensionAt } from './extension';
import { OauthApps } from './OauthApps';
import { SigningKeys } from './SigningKeys';

const ELSEWHERE = '/connect/approve';

describe('oauthProviderExtension', () => {
  it('is the registered oauth_provider extension, with the consent page, the connected apps and the app admin', () => {
    expect(oauthProviderExtension).toMatchObject({ name: 'oauth_provider', displayName: registered.displayName });
    expect(oauthProviderExtension.pages).toEqual([{ path: '/oauth/consent', component: ConsentPage }]);
    // Signed out, the middleware sends the visitor to sign in and back with the query kept.
    expect(oauthProviderExtension).toMatchObject({ privateRoutes: ['/oauth/consent'] });
    expect(oauthProviderExtension.managementTabs).toEqual([
      expect.objectContaining({ id: 'connected-apps', label: 'Connected apps', component: ConnectedApps }),
      expect.objectContaining({ id: 'oauth-apps', label: 'Your OAuth apps', component: OauthApps }),
      expect.objectContaining({ id: 'oauth-signing-keys', component: SigningKeys, requireRole: 'root' }),
    ]);
  });

  it('mounts the consent page where the app says', () => {
    expect(oauthProviderExtensionAt(ELSEWHERE).pages).toEqual([{ path: ELSEWHERE, component: ConsentPage }]);
    expect(oauthProviderExtensionAt(ELSEWHERE)).toMatchObject({ privateRoutes: [ELSEWHERE] });
  });
});
