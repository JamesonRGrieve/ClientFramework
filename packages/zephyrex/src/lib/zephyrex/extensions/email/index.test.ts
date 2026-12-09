// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { emailExtension } from './index';

describe('emailExtension', () => {
  it("pairs with the server's email extension, and places what it declares", () => {
    expect(entryShape(emailExtension)).toEqual({
      name: 'email',
      serverExtension: 'email',
      displayName: 'Email',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
