// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { webhooksExtension } from './index';

describe('webhooksExtension', () => {
  it("pairs with the server's webhooks extension, and places what it declares", () => {
    expect(entryShape(webhooksExtension)).toEqual({
      name: 'webhooks',
      serverExtension: 'webhooks',
      displayName: 'Webhooks',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
