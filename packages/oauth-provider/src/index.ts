// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's oauth_provider extension: the consent page where the signed-in user
// lets an app use their account (or not), and the connected apps they can take that access back from.
export { ConnectedApps } from './ConnectedApps';
export { CONSENT_PATH, ConsentPage, FRESH_SIGN_IN, REQUEST_CLOSED, REQUEST_ID_PARAM } from './ConsentPage';
export { oauthProviderExtension, oauthProviderExtensionAt } from './extension';
export {
  AUTHORIZE_REQUESTS_ENDPOINT,
  AuthorizationRedirectSchema,
  decide,
  describeScope,
  GrantSchema,
  GRANTS_ENDPOINT,
  grantScopes,
  isClosedRequest,
  needsFreshSignIn,
  OPENID_SCOPE,
  PendingAuthorizationSchema,
  redirectHost,
  usePendingAuthorization,
} from './oauthProviderApi';
export type { AuthorizationRedirect, Grant, PendingAuthorization } from './oauthProviderApi';
