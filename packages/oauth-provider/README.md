# @zephyrex/oauth-provider

The client half of the Zephyrex server's `oauth_provider` extension, which makes the server an OAuth 2.0
authorization server and OpenID Connect provider. When another app asks to use a person's account,
the server sends them here to say yes or no. Afterwards they can see the apps they let in and take
that access back.

## Install

```bash
pnpm add @zephyrex/oauth-provider
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { oauthProviderExtension } from '@zephyrex/oauth-provider';

const config: ZephyrexConfig = { extensions: [oauthProviderExtension] };
```

Then set the server's `OAUTH_PROVIDER_CONSENT_URL` to the consent page on the app's own origin, for
example `https://app.example.com/oauth/consent`. Until it is set, the server answers 503 to every
authorization request. To mount the page somewhere else, use `oauthProviderExtensionAt('/connect/approve')`
and point the setting there.

It adds:

- **The consent page** (`/oauth/consent?request_id=…`). It shows the app's name, the host it will send
  the person back to, and each scope in plain words, with the ones already allowed marked. Scopes can
  be unticked, but never `openid` or the last one left. **Allow** or **Deny** records the decision, then
  sends the browser exactly where the server answers. A request that expired or was already answered
  says so and goes nowhere. The page is a private route: a signed-out visitor signs in and comes back
  with the query intact.
- **Connected apps**, a section of the account page: the apps the person let in, each revocable
  after a confirmation. A revoke names the grant as read (If-Match), so one changed on another
  device shows the usual conflict first.

### A request that asks for a fresh sign-in

An app can ask for a sign-in made just now (`prompt=login`) or within `max_age` seconds. For now the
server refuses to approve those with a plain 401, which would end the session. So the page doesn't
send the approval; it offers **Sign in again**, which signs out and comes back to the same request.
Denying still works. Once the server answers those with a step-up refusal, the page will ask for the
sign-in in place instead.

## Exports

- Extension and pages: `oauthProviderExtension`, `oauthProviderExtensionAt`, `ConsentPage`,
  `ConnectedApps`, `CONSENT_PATH`, `REQUEST_ID_PARAM`, and the messages `REQUEST_CLOSED` and
  `FRESH_SIGN_IN`.
- API: `usePendingAuthorization`, `decide`, `isClosedRequest`, `needsFreshSignIn`, `describeScope`,
  `grantScopes`, `redirectHost`, `OPENID_SCOPE`, the endpoints `AUTHORIZE_REQUESTS_ENDPOINT` and
  `GRANTS_ENDPOINT`, and the schemas `PendingAuthorizationSchema`, `AuthorizationRedirectSchema` and
  `GrantSchema` with their types.

Registering clients (an app's id, secret and redirect URIs) is not part of this package yet.

## License

AGPL-3.0-or-later.
