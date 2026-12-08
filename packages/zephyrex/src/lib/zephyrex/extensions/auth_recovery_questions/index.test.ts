// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authRecoveryQuestionsExtension } from './index';

describe('authRecoveryQuestionsExtension', () => {
  it("pairs with the server's auth_recovery_questions extension, and places what it declares", () => {
    expect(entryShape(authRecoveryQuestionsExtension)).toEqual({
      name: 'auth_recovery_questions',
      serverExtension: 'auth_recovery_questions',
      displayName: 'Recovery Questions',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
