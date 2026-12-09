// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { secretVaultExtension } from './index';

describe('secretVaultExtension', () => {
  it("pairs with the server's secret_vault extension, and places what it declares", () => {
    expect(entryShape(secretVaultExtension)).toEqual({
      name: 'secret_vault',
      serverExtension: 'secret_vault',
      displayName: 'Secret Vault',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
