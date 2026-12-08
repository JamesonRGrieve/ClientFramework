// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/oauth-provider', () => {
  it('publishes the consent page, the connected apps, their API and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'AUTHORIZE_REQUESTS_ENDPOINT',
        'AuthorizationRedirectSchema',
        'CONSENT_PATH',
        'ConnectedApps',
        'ConsentPage',
        'FRESH_SIGN_IN',
        'GRANTS_ENDPOINT',
        'GrantSchema',
        'OPENID_SCOPE',
        'PendingAuthorizationSchema',
        'REQUEST_CLOSED',
        'REQUEST_ID_PARAM',
        'decide',
        'describeScope',
        'grantScopes',
        'isClosedRequest',
        'needsFreshSignIn',
        'oauthProviderExtension',
        'oauthProviderExtensionAt',
        'redirectHost',
        'usePendingAuthorization',
      ].sort(),
    );
    expect(published.AUTHORIZE_REQUESTS_ENDPOINT).toBe('/v1/oauth2/authorize/requests');
    expect(published.GRANTS_ENDPOINT).toBe('/v1/oauth2/grants');
    expect(published.CONSENT_PATH).toBe('/oauth/consent');
  });
});
