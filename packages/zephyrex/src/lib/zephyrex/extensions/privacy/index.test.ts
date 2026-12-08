// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { privacyExtension } from './index';

describe('privacyExtension', () => {
  it("pairs with the server's privacy extension, and places what it declares", () => {
    expect(entryShape(privacyExtension)).toEqual({
      name: 'privacy',
      serverExtension: 'privacy',
      displayName: 'Privacy',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
