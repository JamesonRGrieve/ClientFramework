// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authMfaExtension } from './index';

describe('authMfaExtension', () => {
  it("pairs with the server's auth_mfa extension, and places what it declares", () => {
    expect(entryShape(authMfaExtension)).toEqual({
      name: 'auth_mfa',
      serverExtension: 'auth_mfa',
      displayName: 'Multi-Factor Authentication',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
