// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { metaSdkTsExtension } from './index';

describe('metaSdkTsExtension', () => {
  it("pairs with the server's meta_sdk_ts extension, and places what it declares", () => {
    expect(entryShape(metaSdkTsExtension)).toEqual({
      name: 'meta_sdk_ts',
      serverExtension: 'meta_sdk_ts',
      displayName: 'TypeScript SDK',
      pages: [],
      nav: [],
      tabs: ['sdk'],
    });
  });
});
