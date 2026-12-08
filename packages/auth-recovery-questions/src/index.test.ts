// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/auth-recovery-questions', () => {
  it('publishes the section, its data hooks, and the extension that mounts it', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'RECOVERY_QUESTIONS_ENDPOINT',
        'RecoveryQuestionSchema',
        'RecoveryQuestions',
        'authRecoveryQuestionsExtension',
        'recoveryQuestionsApi',
        'useRecoveryQuestions',
      ].sort(),
    );
    expect(published.RECOVERY_QUESTIONS_ENDPOINT).toBe('/v1/user/recovery-questions');
  });
});
