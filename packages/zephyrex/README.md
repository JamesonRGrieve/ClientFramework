# zephyrex

Installable Next.js framework for building apps on the Zephyrex server. It ships a complete app shell
with auth, team management and provider settings. It also has a registry entry for each of the
server's extensions; the `@zephyrex/*` packages add the pages and sections of those that have a UI.

## Quick Start

```bash
mkdir my-app && cd my-app
pnpm init
pnpm add zephyrex @zephyrex/auth zod2gql @jgrieve/forms next react react-dom
```

Create `src/zephyrex.config.ts`:

```typescript
import type { ZephyrexConfig } from 'zephyrex';

const config: ZephyrexConfig = {
  // The browser calls the API on the app's own origin; the middleware proxies it to API_URI, read at
  // runtime (an empty API_URI counts as unset), else to fallbackUpstreamUrl.
  server: { baseUrl: '', fallbackUpstreamUrl: 'http://127.0.0.1:1996' },
  app: { name: 'My App' },
  auth: {
    privateRoutes: ['/team', '/provider'],
    // Optional: sign-in providers the server's oauth_consumer offers; with no email mode it is OAuth-only.
    // authModes: { basic: false, magical: false },
    // oauthProviders: ['google'],
    // An app without accounts: no session guard, and no sign-in entry points in the shell.
    // enabled: false,
  },
};

export default config;
```

Sessions are the server's HttpOnly cookies (`zx_session`, plus `zx_csrf` for writes), so the API must be
same-origin. The middleware proxies `/v1/*`, `/graphql` and the server's `/healthz` to the upstream at
runtime, so the app's middleware matcher must include those paths (`'/v1/:path*'`, `'/graphql'`,
`'/healthz'`). `/health` stays the app's own: probe the server's `/healthz`; `/readyz` on the server
directly, from inside the network, never through the app (its failure body names internal problems,
so it is not proxied), and never the app's `/health`. Leave `upstreamUrl` unset
to take `API_URI` from the environment at runtime; set it only to pin one upstream in code.

An app that serves the API in-process can use `baseUrl: '/api'` instead. For OAuth sign-in, allow
`<app>/user/close/<provider>` in the server's redirect allowlist.

Create `src/app/Providers.tsx`, a client module that imports the config itself. The config carries
components (nav icons, a logo, extensions' pages and slots), which a server layout cannot pass to a
client component as a prop: passed from `layout.tsx`, every page of a production build answers 500.

```tsx
'use client';
import { ZephyrexApp } from 'zephyrex';
import config from '@/zephyrex.config';

export function Providers({ children }) {
  return <ZephyrexApp config={config}>{children}</ZephyrexApp>;
}
```

Then `src/app/layout.tsx` renders it (the layout may still read the config's plain values, such as
the app name for metadata):

```tsx
import { Providers } from './Providers';

export default function Layout({ children }) {
  return (
    <html lang='en'>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

Create `src/proxy.ts` (Next 16's middleware):

```typescript
import { createMiddleware } from 'zephyrex';
import config from '@/zephyrex.config';
export default createMiddleware(config);
```

The middleware sends a Content-Security-Policy with a fresh nonce on every response: scripts run only
with that nonce or when a trusted script loaded them (`'strict-dynamic'`), with no plugins, framing or
cross-origin form posts. Next stamps the nonce on its own scripts, which needs pages rendered per
request (the root layout reads cookies, so they are). A server component that renders its own
`<script>` reads the nonce from the `NONCE_HEADER` request header; a client can't supply it, since
the middleware drops whatever a request brings under that name. Add an app's sources with
`security.csp` in the config, e.g. `{ 'connect-src': ['https://analytics.example.org'] }`; a source
that is not a single source (whitespace, `;` or `,`) stops the server at start.

### Security settings

Everything security-related sits under `security` in the config, read through `securityConfig`
(its doc comment states the defaults):

```typescript
security: {
  csp: { 'connect-src': ['https://analytics.example.org'] },
  headers: { hsts: false, permissions: { microphone: '(self)' } },
  thirdParty: { gravatar: false, remoteMedia: false },
  securityTxt: { contact: 'mailto:security@example.com', policy: 'https://example.com/security' },
  robotsTxt: { sitemap: true },
},
```

The keys these replace still work until every app has moved; in development each logs once which
key to use instead, and setting one setting under both its old and new key stops the server at start.

| Deprecated key                     | Set instead                             |
| ---------------------------------- | --------------------------------------- |
| `contentSecurityPolicy`            | `security.csp`                          |
| `server.securityHeaders`           | `security.headers`                      |
| `app.gravatar`                     | `security.thirdParty.gravatar`          |
| `app.remoteMedia`                  | `security.thirdParty.remoteMedia`       |
| `app.securityContact`              | `security.securityTxt.contact`          |
| `app.securityPolicyUrl`            | `security.securityTxt.policy`           |
| `app.robotsTxt`                    | `security.robotsTxt: true`              |
| `app.robotsTxt` with `app.sitemap` | `security.robotsTxt: { sitemap: true }` |

`auth.recaptchaSiteKey` stays where it is: it configures sign-in, and the policy follows it.

Create `src/app/[...slug]/page.tsx`:

```tsx
'use client';
import { ZephyrexRouter } from 'zephyrex';
import { use } from 'react';

export default function CatchAll({ params, searchParams }) {
  return <ZephyrexRouter params={use(params)} searchParams={use(searchParams)} />;
}
```

## Extensions

Import individual extensions or all at once:

```typescript
import { authMfaExtension, webhooksExtension } from 'zephyrex/extensions';
import { allExtensions } from 'zephyrex/extensions';
```

Add to config:

```typescript
const config: ZephyrexConfig = {
  extensions: [authMfaExtension, webhooksExtension, myCustomExtension],
};
```

An extension with a UI has its own package, which extends the registry entry with its pages and
sections, e.g. `import { erpExtension } from '@zephyrex/erp'`. The repository README lists them.

## Custom Extensions

```typescript
import type { ZephyrexClientExtension } from 'zephyrex';

export const myExtension: ZephyrexClientExtension = {
  name: 'analytics',
  serverExtension: 'analytics',
  pages: [{ path: 'analytics', component: AnalyticsPage }],
  navItems: [{ title: 'Analytics', url: '/analytics', role: 'admin' }],
  settingsPanel: AnalyticsSettings,
  pageSlots: {
    team: [{ position: 'after', component: TeamAnalyticsWidget }],
  },
};
```

An extension whose pages need a signed-in user lists their path prefixes in `privateRoutes`, e.g.
`privateRoutes: ['/oauth']`. They join the app's `auth.privateRoutes`: a signed-out visit is sent to
sign in and brought back to the same path and query, and robots.txt (when on) disallows them. An app
can add routes but can't unlist one an extension guards. An app that already lists the same prefix
keeps working; the two merge.

A nav entry's `role` (`'admin'` or `'superadmin'`) shows it only to someone holding that role in the
active team, as `RequireRole` decides, and hides its children with it. `'root'` shows it only to the
server's ROOT account. It is not a security boundary: the page still guards itself. A custom sidebar
reads the filtered entries with `useNavItems()`.

`'root'` reads `is_root` from `GET /v1/user`, which needs zephyrex server ca701ab2 or later. An older
server never sends it, so nobody counts as ROOT: root entries and tabs stay hidden, and the template's
`/admin` pages show their ROOT-only note to every account.

`RequireRole` guards part of a page the same way, with a `gate` prop that takes the same values:

```tsx
<RequireRole gate='admin' fallback={<p>Only an admin can delete the team.</p>}>
  <DeleteTeamButton />
</RequireRole>
```

Its old `role` prop still works for one more set, with a console warning in development. It is
deprecated because the a11y linters read any `role` attribute as an ARIA role (biome's
`useValidAriaRole` flags `role='admin'`). To migrate, rename the prop: `<RequireRole role='admin'>`
becomes `<RequireRole gate='admin'>`. A nav entry's `role` is a config field, not an attribute, and
stays as it is.

## Hooks

```typescript
import { useUser, useRole, useTeams, useClient, useProviders } from 'zephyrex';
```

## Zod Models From the Server's Schema

`zephyrex-schema` writes zod models from the server's GraphQL schema: a schema and an inferred type
for every enum, object, interface, input and union (`TeamSchema` and `Team`). Commit both the module
and the saved schema. A production build reads the saved copy, because the server answers
introspection only in development (`GRAPHQL_DEV_TOOLS`).

```bash
# Development: ask a running server (local or a dev server), and keep a copy of its schema
zephyrex-schema --url http://localhost:1996/graphql --save schema.json --out src/schema.generated.ts
# Production and CI: no server to ask
zephyrex-schema --from schema.json --out src/schema.generated.ts
# CI: fail when the module no longer matches the saved schema
zephyrex-schema --from schema.json --out src/schema.generated.ts --check
```

- **Credentials:** `--token-env VAR` sends the bearer token in the environment variable `VAR`, and
  `--api-key-env VAR` sends an API key as `X-API-Key`. A credential never goes on the command line.
- **Scalars:** the server's own scalars and GraphQL's are known. A scalar the module has no zod type
  for stops the run until you name one, with `--scalar Money=string` (string, number, integer,
  boolean, date, datetime, uuid, json or file).
- **Safety:** the server's names are written into the module as code, so every type, field, enum
  value and union member must be a GraphQL name. Any other name stops the run before anything is
  written. The module's header names the saved file, never the server's address.
- **Fields:** a nullable output field is `z.nullable`; a nullable input field may also be left out.
  The root Query, Mutation and Subscription types are not written.

The generator is also importable as `generateZodModule` from `zephyrex/schema`.

## Environment Variables

The template app reads these in `zephyrex.config.ts` and `next.config.js`:

```
API_URI=http://127.0.0.1:1996      # where the Next server reaches the API, read at runtime (proxy target)
APP_URI=http://localhost:1109      # the app's public address (cookie domain, metadata)
PRIVATE_ROUTES=/team,/provider
```

The framework's middleware reads two itself, so sign-up can be switched off without a code change:

```
REGISTRATION_MODE=closed           # the server's own setting: open (default), invite, sso or closed
SIGNUP_DISABLED_PATH=/waitlist     # where <authPath>/register goes while closed; unset, it is not found (404)
```

Only `closed` turns the sign-up page away; signing in is never affected. Give the client the same
`REGISTRATION_MODE` as the server, which refuses sign-ups by it too.

Linked packages are installed as injected copies until they are published; after rebuilding one, refresh
the copy without rewriting the version specifiers:

```bash
pnpm update --no-save zephyrex @zephyrex/auth @jgrieve/forms zod2gql
```

## License

AGPL-3.0-or-later
