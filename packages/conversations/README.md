# @zephyrex/conversations

Conversations in a Zephyrex app: direct messages and group chats between users, their threaded
messages, and who is in them. It is the client half of the Zephyrex server's `conversations`
extension.

## Install

```bash
pnpm add @zephyrex/conversations
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { conversationsExtension } from '@zephyrex/conversations';

const config: ZephyrexConfig = { extensions: [conversationsExtension] };
```

It adds these pages, and a **Conversations** menu entry:

- `/conversations`: the user's conversations.
- `/conversations/:conversationId`: one conversation, with its messages, files and participants.

## Server version

This package needs a Zephyrex server at f50abdb5 or later. From that version the server reads a
conversation's participants at their own route, `/v1/conversation/{id}/participants`, which the
participants list and its refreshes read. An app pinned to an older server, which has no such read
(only adding and removing there), would show no one in a conversation.

## Exports

- Extension and pages: `conversationsExtension`, `ConversationsPage`, `ConversationPage`, and the paths
  `CONVERSATIONS_PATH` and `conversationPagePath`.
- Conversations: `useConversations`, `useConversation`, `useConversationActions`, `createGroupChat`,
  `openDirectMessage`.
- Messages: `useMessages`, `useMessageActions`, `sendMessage`, `sendVoiceMessage`.
- Participants: `useParticipants`, `useParticipantActions`, `addParticipant`.
- Feedback on messages: `useMyFeedback`, `useFeedbackActions`, `rateMessage`.
- Files made in the conversation: `useArtifacts`.
- The zod schemas and types for each.

## License

AGPL-3.0-or-later
