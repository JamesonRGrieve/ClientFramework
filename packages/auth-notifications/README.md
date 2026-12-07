# @zephyrex/auth-notifications

The notification centre in a Zephyrex app: everything delivered to the signed-in user, newest first,
marked read and acknowledged in place. It is the client half of the Zephyrex server's
`auth_notifications` extension, built on zephyrex's notification hooks.

## Install

```bash
pnpm add @zephyrex/auth-notifications
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `react`, `swr` and `zod`.

## Use

```typescript
import { authNotificationsExtension } from '@zephyrex/auth-notifications';

const config: ZephyrexConfig = { extensions: [authNotificationsExtension] };
```

It adds the page `/notifications`, where the registered **Notifications** menu entry (with its
unread count) already points.

## Exports

- Extension and page: `authNotificationsExtension`, `NotificationsPage`.
- Acknowledging: `useAcknowledgeNotification`, beside zephyrex's `useNotifications` and
  `useMarkNotificationRead`; `USER_NOTIFICATIONS_ENDPOINT`.
