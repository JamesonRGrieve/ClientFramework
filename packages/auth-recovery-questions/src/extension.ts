// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { authRecoveryQuestionsExtension as registered } from 'zephyrex/extensions/auth_recovery_questions';
import { RecoveryQuestions } from './RecoveryQuestions';

// After the sign-in sections (two-factor, passkeys, sessions), which share priority 20.
const RECOVERY_QUESTIONS_PRIORITY = 25;

/** The auth_recovery_questions client extension with its account security section, for an app's `extensions`. */
export const authRecoveryQuestionsExtension: ZephyrexClientExtension = {
  ...registered,
  managementTabs: [
    {
      id: 'recovery-questions',
      label: 'Recovery questions',
      component: RecoveryQuestions,
      priority: RECOVERY_QUESTIONS_PRIORITY,
    },
  ],
};
