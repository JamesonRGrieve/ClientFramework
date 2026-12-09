# @zephyrex/external-vtt

A Foundry world's live changes, for the members of the campaign on it, from a Zephyrex server. It is
the client half of the server's `external_vtt` extension (`GET /v1/external_vtt/{world_id}/stream`).

## Install

```bash
pnpm add @zephyrex/external-vtt
```

Peer dependencies: `zephyrex`, `react`, `swr` and `zod`.

## Use

Wrap the view of a world's documents (its people, scenes, combat) in `LiveWorld`:

```tsx
import { LiveWorld } from '@zephyrex/external-vtt';

<LiveWorld worldId={worldId} onResync={() => void refetchScene()}>
  <SceneView />
</LiveWorld>;
```

- A notice says what changed and to which document (`fvtt:<world>:<Foundry UUID>`), never the change
  itself: a whisper or a hidden token's move is still only "this changed". Every cached read whose URL
  names the document is asked again, under the user's own access. A notice naming no document asks
  again every read naming the world. `onNotice` gets each notice, for reads keyed some other way.
- Nothing is replayed after a dropped connection. On every (re)connect the world's reads are asked again
  and `onResync` runs.
- A line says whether the view is live, connecting, or waiting to try again.
- When the user is no longer a member of the campaign, the server sends `revoked` and ends the stream.
  The view ends with it, and says so.
- Someone who isn't a member is refused the stream exactly as for a world that doesn't exist (404), so
  it is tried again after a wait (1 s, doubling to 60 s).

To follow a world without the view, use `useWorldEvents(worldId, { onNotice, onResync })`, which answers
`{ status, revoked }`.

## Exports

- Components: `LiveWorld` (and its props type), `WorldView`, `REVOKED_TEXT`.
- Data: `useWorldEvents`, `worldStreamPath`, `keyNames` (whether a cached read's URL names an id),
  `VttNoticeSchema`, `EXTERNAL_VTT_ENDPOINT`, and the types.

## License

AGPL-3.0-or-later
