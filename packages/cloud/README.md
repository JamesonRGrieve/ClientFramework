# @zephyrex/cloud

The signed-in user's own Google Drive, browsed, searched and read as text from a Zephyrex server. It is
the client half of the server's `cloud` extension (`/v1/cloud`).

## Install

```bash
pnpm add @zephyrex/cloud
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { cloudExtension } from '@zephyrex/cloud';

const config: ZephyrexConfig = { extensions: [cloudExtension] };
```

It adds a **Cloud files** tab to the account page: the user's Drive to browse, and the file they open,
shown as text. To let a user pick a file in your own page, render the picker:

```tsx
import { CloudFilePicker } from '@zephyrex/cloud';

<CloudFilePicker onPick={(file) => setDraft(file.content)} />;
```

- The top lists every readable file in the Drive, folders first, then the newest. A folder lists what is
  in it. A search matches names (at most 200 characters).
- Only Google Docs (exported as Markdown) and text or Markdown files are listed and read.
- Drive is reached with the user's own Google sign-in, linked under Connected Accounts. Nothing is kept
  on the server.
- A user who never signed in with Google is asked to connect Drive, with a link to Connected Accounts.
  A sign-in that did not grant reading Drive asks them to sign in again. Drive limiting requests or not
  answering is said in plain words, with a way to try again.

## Exports

- Extension and components: `cloudExtension`, `CloudFiles`, `CloudFilePicker` (and its props type).
- Data: `useCloudFiles`, `readCloudFile`, `filesPath`, `cloudRefusal` (a refusal in words, and whether
  linking Google mends it), `CLOUD_ENDPOINT`, `GOOGLE_DRIVE`, `GOOGLE_DRIVE_NAME`, `MAX_SEARCH_LENGTH`, and
  the zod schemas and types.

## License

AGPL-3.0-or-later
