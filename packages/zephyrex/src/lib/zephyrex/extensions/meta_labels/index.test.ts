// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { metaLabelsExtension } from './index';

describe('metaLabelsExtension', () => {
  it("pairs with the server's meta_labels extension, and places what it declares", () => {
    expect(entryShape(metaLabelsExtension)).toEqual({
      name: 'meta_labels',
      serverExtension: 'meta_labels',
      displayName: 'Labels',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
