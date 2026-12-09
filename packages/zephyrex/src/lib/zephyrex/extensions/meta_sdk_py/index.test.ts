// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { metaSdkPyExtension } from './index';

describe('metaSdkPyExtension', () => {
  it("pairs with the server's meta_sdk_py extension, and places what it declares", () => {
    expect(entryShape(metaSdkPyExtension)).toEqual({
      name: 'meta_sdk_py',
      serverExtension: 'meta_sdk_py',
      displayName: 'Python SDK',
      pages: [],
      nav: [],
      tabs: ['sdk'],
    });
  });
});
