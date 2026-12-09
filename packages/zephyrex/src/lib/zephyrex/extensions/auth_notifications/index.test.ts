// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authNotificationsExtension } from './index';

describe('authNotificationsExtension', () => {
  it("pairs with the server's auth_notifications extension, and places what it declares", () => {
    expect(entryShape(authNotificationsExtension)).toEqual({
      name: 'auth_notifications',
      serverExtension: 'auth_notifications',
      displayName: 'Notifications',
      pages: [],
      nav: ['Notifications -> /notifications'],
      tabs: [],
    });
  });
});
