# @zephyrex/privacy

Privacy administration in a Zephyrex app: legal holds on a user's data. It is the client half of the
Zephyrex server's `privacy` extension. While a hold is in place, nothing of the user's is erased or
purged, even on their own request; placing and releasing one is audited.

## Install

```bash
pnpm add @zephyrex/privacy
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { privacyExtension } from '@zephyrex/privacy';

const config: ZephyrexConfig = { extensions: [privacyExtension] };
```

It adds a **Legal holds** tab to the account page, shown only to a superadmin. The server answers
only its root administrator (ROOT); anyone else is refused.

## Exports

- Extension and tab: `privacyExtension`, `LegalHolds`.
- Reads and writes: `useLegalHold`, `placeLegalHold`, `releaseLegalHold`, `legalHoldPath`,
  `LEGAL_HOLD_ENDPOINT`, `LegalHoldSchema` (and its type `LegalHold`), `MAX_REASON`.
