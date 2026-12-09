// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { metaSdkRsExtension } from './index';

describe('metaSdkRsExtension', () => {
  it("pairs with the server's meta_sdk_rs extension, and places what it declares", () => {
    expect(entryShape(metaSdkRsExtension)).toEqual({
      name: 'meta_sdk_rs',
      serverExtension: 'meta_sdk_rs',
      displayName: 'Rust SDK',
      pages: [],
      nav: [],
      tabs: ['sdk'],
    });
  });
});
