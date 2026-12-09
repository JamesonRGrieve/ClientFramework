// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { metadataExtension } from './index';

describe('metadataExtension', () => {
  it("pairs with the server's metadata extension, and places what it declares", () => {
    expect(entryShape(metadataExtension)).toEqual({
      name: 'metadata',
      serverExtension: 'metadata',
      displayName: 'Metadata',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
