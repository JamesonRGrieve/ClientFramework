// SPDX-License-Identifier: AGPL-3.0-or-later
import { createExtension } from '../createExtension';

/** Where the notification inbox is; the sidebar counts unread notifications on a link here. */
export const NOTIFICATIONS_URL = '/notifications';

// The registration: the Notifications menu entry at NOTIFICATIONS_URL. The inbox page there comes from
// @zephyrex/auth-notifications, whose extension spreads this one and adds the page.
export const authNotificationsExtension = createExtension('auth_notifications', {
  displayName: 'Notifications',
  description: 'User notification preferences and delivery',
  navItems: [{ title: 'Notifications', url: NOTIFICATIONS_URL }],
});
