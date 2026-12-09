// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authMagicLinkExtension } from './index';

describe('authMagicLinkExtension', () => {
  it("pairs with the server's auth_magic_link extension, and places what it declares", () => {
    expect(entryShape(authMagicLinkExtension)).toEqual({
      name: 'auth_magic_link',
      serverExtension: 'auth_magic_link',
      displayName: 'Magic Link Login',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
