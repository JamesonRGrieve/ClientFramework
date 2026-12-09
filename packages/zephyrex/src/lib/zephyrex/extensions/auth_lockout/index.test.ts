// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authLockoutExtension } from './index';

describe('authLockoutExtension', () => {
  it("pairs with the server's auth_lockout extension, and places what it declares", () => {
    expect(entryShape(authLockoutExtension)).toEqual({
      name: 'auth_lockout',
      serverExtension: 'auth_lockout',
      displayName: 'Account Lockout',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
