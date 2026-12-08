// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { databaseExtension } from './index';

describe('databaseExtension', () => {
  it("pairs with the server's database extension, and places what it declares", () => {
    expect(entryShape(databaseExtension)).toEqual({
      name: 'database',
      serverExtension: 'database',
      displayName: 'Database',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
