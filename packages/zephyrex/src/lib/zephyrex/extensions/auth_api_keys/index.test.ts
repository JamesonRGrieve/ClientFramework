// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authApiKeysExtension } from './index';

describe('authApiKeysExtension', () => {
  it("pairs with the server's auth_api_keys extension, and places what it declares", () => {
    expect(entryShape(authApiKeysExtension)).toEqual({
      name: 'auth_api_keys',
      serverExtension: 'auth_api_keys',
      displayName: 'API Keys',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
