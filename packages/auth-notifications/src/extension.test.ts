// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { authNotificationsExtension as registered } from 'zephyrex/extensions/auth_notifications';
import { authNotificationsExtension } from './extension';
import { NotificationsPage } from './NotificationsPage';

describe('authNotificationsExtension', () => {
  it('is the registered notifications extension, with the centre at its menu entry', () => {
    expect(authNotificationsExtension).toMatchObject({ name: registered.name, displayName: registered.displayName });
    expect(authNotificationsExtension.navItems).toEqual(registered.navItems);
    expect(authNotificationsExtension.pages).toEqual([{ path: '/notifications', component: NotificationsPage }]);
  });

  it('keeps its pages behind sign-in', () => {
    expect(authNotificationsExtension.privateRoutes).toEqual(['/notifications']);
  });
});
