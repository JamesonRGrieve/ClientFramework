// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory recovery questions server for the package's tests and stories (never compiled into
// dist): the caller-scoped list the server adds, and its create, change and delete routes, each
// change held to the row's version. The list never answers an answer back, and a list query that
// names the write-only answer (a filter, a sort or a field) is a 422. A write is answered with the row
// as stored, answer included, which is what the client's schema must drop.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { restTable } from 'zephyrex/testing/msw';
import { z } from 'zod';
import { RECOVERY_QUESTIONS_ENDPOINT, type RecoveryQuestion, RecoveryQuestionSchema } from './recoveryQuestionsApi';

const HTTP_UNPROCESSABLE = 422;

/** A question as the mock stores it: with the answer the write sent, which the client never reads. */
const StoredQuestionSchema = RecoveryQuestionSchema.extend({ answer: z.string().optional() });
type StoredQuestion = z.infer<typeof StoredQuestionSchema>;

/** Whether a list query names the write-only `answer`: as a filter (`answer`, `answer__eq`), a sort or a field. */
export function asksForAnswer(query: URLSearchParams): boolean {
  const named = (value: string): boolean => value.split(',').some((field) => field.trim() === 'answer');
  return [...query.entries()].some(
    ([key, value]) => key.split('__')[0] === 'answer' || ((key === 'sort_by' || key === 'fields') && named(value)),
  );
}

/** The signed-in user the fixture belongs to. */
export const FIXTURE_USER = { id: 'user-ada', email: 'ada@example.test', first_name: 'Ada' };

/** When the fixture's rows were recorded: their version until a test or story changes one. */
export const FIXTURE_VERSION = '2026-12-01T09:00:00.000001';

/** One question already set. */
export function recoveryQuestionsFixture(): RecoveryQuestion[] {
  return [{ id: 'rq-1', user_id: FIXTURE_USER.id, question: 'First pet?', created_at: FIXTURE_VERSION, updated_at: null }];
}

/** The questions as stored, with the answers each write sent (which the routes never answer back). */
export interface RecoveryQuestionsStore {
  questions: StoredQuestion[];
}

/** The user route and the recovery questions routes over `store`. */
export function recoveryQuestionsHandlers(
  store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() },
): RequestHandler[] {
  const hidden = (rows: StoredQuestion[]): RecoveryQuestion[] =>
    rows.map((row) => ({
      id: row.id,
      user_id: row.user_id,
      question: row.question,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  return [
    http.get('*/v1/user', () => HttpResponse.json({ user: FIXTURE_USER })),
    http.get(`*${RECOVERY_QUESTIONS_ENDPOINT}`, ({ request }) =>
      asksForAnswer(new URL(request.url).searchParams)
        ? HttpResponse.json({ detail: { invalid_fields: ['answer'] } }, { status: HTTP_UNPROCESSABLE })
        : HttpResponse.json({ user_recovery_questions: hidden(store.questions) }),
    ),
    ...restTable({
      rows: () => store.questions,
      set: (rows) => {
        store.questions = rows;
      },
      schema: StoredQuestionSchema,
      endpoint: RECOVERY_QUESTIONS_ENDPOINT,
      single: 'user_recovery_question',
      plural: 'user_recovery_questions',
      filters: [],
    }),
  ];
}
