# @zephyrex/gatherings

Gatherings in a Zephyrex app: events a host invites people to. Each guest answers yes, maybe or
no with a note for the host; with a limit on places, places go in the order guests said yes and the
rest wait in line. A guest may propose another time, which the host accepts (moving the gathering
and asking everyone again) or declines. It is the client half of the Zephyrex server's
`gatherings` extension (`/v1/gatherings`).

## Install

```bash
pnpm add @zephyrex/gatherings
```

Peer dependencies: `zephyrex`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { gatheringsExtension } from '@zephyrex/gatherings';

const config: ZephyrexConfig = { extensions: [gatheringsExtension] };
```

It adds a **Gatherings** menu entry and the page `/gatherings`. `GatheringsPage` takes `people`
(`{ id, name }[]`): the accounts the app lets the user invite, which also name the guests. An app
that knows people mounts its own page and passes them.

Every action names the gathering as the page read it (If-Match), so nobody answers a time they
have not seen; a stale one shows the gathering as it now stands. A change that would notify people
too often in an hour is held back by the server and says so.

**Add to calendar** puts it in the user's first connected calendar (with the server's `calendar`
extension), where it follows changes and calling off. **Download for another calendar** gives an
`.ics` file built from the gathering; that copy does not follow changes.

## Exports

- Extension and pages: `gatheringsExtension`, `GatheringsPage`, `GatheringView`, `GatheringForm`, `GATHERINGS_PATH`.
- Reads and writes: `useMyGatherings`, `useGathering`, `gatheringsApi`, `GATHERINGS_ENDPOINT`, and the messages
  `STALE_GATHERING` and `TOO_MANY_NOTICES`.
- Model: `GatheringSchema`, `ANSWERS`, `answerLabel`, `standing`, `gatheringIcs`, `LIMITS`.

## License

AGPL-3.0-or-later.
