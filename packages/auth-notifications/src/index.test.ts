// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/auth-notifications', () => {
  it('publishes the notification centre, acknowledging, and the extension that mounts it', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'NotificationsPage',
        'USER_NOTIFICATIONS_ENDPOINT',
        'authNotificationsExtension',
        'useAcknowledgeNotification',
      ].sort(),
    );
    expect(published.USER_NOTIFICATIONS_ENDPOINT).toBe('/v1/user-notifications');
  });
});
