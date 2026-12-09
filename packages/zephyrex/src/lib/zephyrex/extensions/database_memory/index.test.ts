// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { databaseMemoryExtension } from './index';

describe('databaseMemoryExtension', () => {
  it("pairs with the server's database_memory extension, and places what it declares", () => {
    expect(entryShape(databaseMemoryExtension)).toEqual({
      name: 'database_memory',
      serverExtension: 'database_memory',
      displayName: 'In-Memory Store',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
