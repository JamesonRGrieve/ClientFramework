// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's auth_notifications extension: the signed-in user's notification
// centre, on zephyrex's notification hooks (useNotifications, useMarkNotificationRead).
export { authNotificationsExtension } from './extension';
export { NotificationsPage } from './NotificationsPage';
export { USER_NOTIFICATIONS_ENDPOINT, useAcknowledgeNotification } from './notificationsApi';
