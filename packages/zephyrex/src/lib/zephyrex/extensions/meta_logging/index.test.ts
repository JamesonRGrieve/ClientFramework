// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { metaLoggingExtension } from './index';

describe('metaLoggingExtension', () => {
  it("pairs with the server's meta_logging extension, and places what it declares", () => {
    expect(entryShape(metaLoggingExtension)).toEqual({
      name: 'meta_logging',
      serverExtension: 'meta_logging',
      displayName: 'Meta Logging',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
