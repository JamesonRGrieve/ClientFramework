// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authSessionExtension } from './index';

describe('authSessionExtension', () => {
  it("pairs with the server's auth_session extension, and places what it declares", () => {
    expect(entryShape(authSessionExtension)).toEqual({
      name: 'auth_session',
      serverExtension: 'auth_session',
      displayName: 'Session Management',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
