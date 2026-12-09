// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { observabilityExtension } from './index';

describe('observabilityExtension', () => {
  it("pairs with the server's observability extension, and places what it declares", () => {
    expect(entryShape(observabilityExtension)).toEqual({
      name: 'observability',
      serverExtension: 'observability',
      displayName: 'Observability',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
