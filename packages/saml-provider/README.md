# @zephyrex/saml-provider

The administrator's page for a Zephyrex server acting as a SAML 2.0 identity provider: the service
providers (SPs) it signs people in to. It is the client half of the server's `saml_provider` extension.

## Install

```bash
pnpm add @zephyrex/saml-provider
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { samlProviderExtension } from '@zephyrex/saml-provider';

const config: ZephyrexConfig = { extensions: [samlProviderExtension] };
```

It adds the page `/saml/service-providers` and a **SAML service providers** menu entry. Only the
server's ROOT account sees the entry, and the server refuses everyone else on every route.

On the page you can:

- register an SP: its name, entity ID, ACS URLs (https, or plain http to localhost), its certificate,
  whether it must sign its requests, whether assertions are encrypted to it, whether sign-in may start
  here (IdP-initiated), how the user is named to it (a private persistent id, or their email), and which
  of the user's fields it is sent;
- edit or delete one;
- select several and turn them on or off together.

The page also links the IdP metadata (`/v1/saml_provider/metadata`) that each SP is configured from.

Every change names the SP as it was loaded (`If-Match`). A change to one SP that changed in another tab
is refused and shown as it is now. A batch names each target's version (`target_ids[].if_match`), and
if one of them changed, nothing in the batch is changed.

## Exports

- Extension and page: `samlProviderExtension`, `SERVICE_PROVIDERS_PATH`, `ServiceProvidersPage`,
  `ServiceProviderForm`, and the notices `CHANGED` and `CHANGED_ANY`.
- Data:
  - `useServiceProviders`, `createServiceProvider`, `updateServiceProvider`, `deleteServiceProvider` and
    `setServiceProvidersEnabled` (the batch);
  - `fieldsProblem` and `acsUrlProblem` (the server's checks, before sending), `samlProblem` (refusals in
    words), `EMPTY_FIELDS` and `fieldsOf`;
  - the server's caps and vocabularies, and the zod schema and types.

## License

AGPL-3.0-or-later
