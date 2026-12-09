// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's oauth_provider extension: the consent page where the signed-in user
// lets an app use their account (or not), the connected apps they can take that access back from,
// the OAuth apps they registered (a secret shown once), and, for ROOT, the signing key rotation.
export { ConnectedApps } from './ConnectedApps';
export {
  APPLICATION_TYPES,
  CLIENTS_ENDPOINT,
  ClientRegisteredSchema,
  ClientSecretRotatedSchema,
  clientProblem,
  deleteClient,
  DISCOVERY_ENDPOINT,
  KEYS_ROTATE_ENDPOINT,
  MAX_CLIENT_NAME,
  MAX_REDIRECT_URIS,
  OauthClientSchema,
  redirectUrisOf,
  registerClient,
  RotatedKeysSchema,
  rotateClientSecret,
  rotateSigningKeys,
  updateClient,
  useOauthClients,
  useSupportedScopes,
} from './clientsApi';
export type {
  ApplicationType,
  ClientChanges,
  ClientRegistered,
  ClientSecretRotated,
  NewClient,
  OauthClient,
} from './clientsApi';
export { CONSENT_PATH, ConsentPage, FRESH_SIGN_IN, REQUEST_CLOSED, REQUEST_ID_PARAM } from './ConsentPage';
export { oauthProviderExtension, oauthProviderExtensionAt } from './extension';
export { OauthApps } from './OauthApps';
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
export { RegisterAppForm } from './RegisterAppForm';
export { SecretOnce } from './SecretOnce';
export { SigningKeys } from './SigningKeys';
