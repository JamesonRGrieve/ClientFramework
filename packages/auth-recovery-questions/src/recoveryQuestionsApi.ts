// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { recordApi, useList } from 'zephyrex';
import { z } from 'zod';

/** The user's own recovery questions (the server's auth_recovery_questions extension). */
export const RECOVERY_QUESTIONS_ENDPOINT = '/v1/user/recovery-questions';

const optionalText = z.string().nullable().optional();

/**
 * A recovery question as the server lists it: the question, never its answer. `answer` is
 * write-only (sent when a question is set or its answer changed; the server keeps only its hash), and
 * it is not part of this schema, so an answer in anything the server sends back is dropped by the
 * parse and never reaches the cache.
 */
export const RecoveryQuestionSchema = z.object({
  id: z.string(),
  user_id: optionalText,
  question: z.string(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type RecoveryQuestion = z.infer<typeof RecoveryQuestionSchema>;

/** A question to set: whose it is (the signed-in user's own id), the question and its answer. */
export interface NewRecoveryQuestion {
  [key: string]: string;
  user_id: string;
  question: string;
  answer: string;
}

/** What a change may send: a new question, a new answer, or both. */
type QuestionChanges = { question?: string; answer?: string };

/** Sets, changes and removes the user's questions, each change guarded by the version it was read at. */
export const recoveryQuestionsApi = recordApi<RecoveryQuestion, NewRecoveryQuestion, QuestionChanges>({
  endpoint: RECOVERY_QUESTIONS_ENDPOINT,
  resource: 'user_recovery_question',
  schema: RecoveryQuestionSchema,
});

/** The signed-in user's recovery questions, oldest first (the server lists only the caller's own). */
export function useRecoveryQuestions(): SWRResponse<RecoveryQuestion[], Error, undefined> {
  return useList(RECOVERY_QUESTIONS_ENDPOINT, 'user_recovery_questions', RecoveryQuestionSchema, {
    sort: (a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''),
  });
}
