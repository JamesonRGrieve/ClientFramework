// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { NOTIFICATIONS_URL, authNotificationsExtension as registered } from 'zephyrex/extensions/auth_notifications';
import { NotificationsPage } from './NotificationsPage';

/**
 * The auth_notifications client extension, for an app's `extensions`: the notification centre at the
 * registered Notifications menu entry's address, whose unread count the sidebar already shows.
 */
export const authNotificationsExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [NOTIFICATIONS_URL],
  pages: [{ path: NOTIFICATIONS_URL, component: NotificationsPage }],
};
