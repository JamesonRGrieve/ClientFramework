// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's auth_recovery_questions extension: the user's own account
// recovery questions, set and changed from account security.
export { authRecoveryQuestionsExtension } from './extension';
export { RecoveryQuestions } from './RecoveryQuestions';
export {
  RECOVERY_QUESTIONS_ENDPOINT,
  type NewRecoveryQuestion,
  type RecoveryQuestion,
  RecoveryQuestionSchema,
  recoveryQuestionsApi,
  useRecoveryQuestions,
} from './recoveryQuestionsApi';
