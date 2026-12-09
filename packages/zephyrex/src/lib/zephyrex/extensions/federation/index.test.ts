// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { federationExtension } from './index';

describe('federationExtension', () => {
  it("pairs with the server's federation extension, and places what it declares", () => {
    expect(entryShape(federationExtension)).toEqual({
      name: 'federation',
      serverExtension: 'federation',
      displayName: 'Federation',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
