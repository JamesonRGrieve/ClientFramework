// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { authRecoveryQuestionsExtension as registered } from 'zephyrex/extensions/auth_recovery_questions';
import { authRecoveryQuestionsExtension } from './extension';
import { RecoveryQuestions } from './RecoveryQuestions';

describe('authRecoveryQuestionsExtension', () => {
  it('is the registered extension, with the questions as an account security section', () => {
    expect(authRecoveryQuestionsExtension).toMatchObject({ name: registered.name, displayName: registered.displayName });
    expect(authRecoveryQuestionsExtension.managementTabs).toEqual([
      { id: 'recovery-questions', label: 'Recovery questions', component: RecoveryQuestions, priority: 25 },
    ]);
  });
});
