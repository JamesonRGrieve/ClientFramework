// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import { z } from 'zod';
import { asksForAnswer, recoveryQuestionsFixture, recoveryQuestionsHandlers } from './recoveryQuestions.mocks';
import { RecoveryQuestionSchema } from './recoveryQuestionsApi';

const BASE = 'http://localhost:1996';
const QUESTIONS = `${BASE}/v1/user/recovery-questions`;
const ListSchema = z.object({ user_recovery_questions: z.array(RecoveryQuestionSchema) });
/** The list as sent, every field kept: to see what the mock answers, not what the client keeps. */
const RawListSchema = z.object({ user_recovery_questions: z.array(z.record(z.string(), z.json())) });
const RefusalSchema = z.object({ detail: z.object({ invalid_fields: z.array(z.string()) }) });

describe('the mock recovery questions server', () => {
  it('lists the caller’s questions in the server’s envelope, without answers', async () => {
    const store = { questions: [{ ...recoveryQuestionsFixture()[0], id: 'rq-1', question: 'First pet?', answer: 'Rex' }] };
    const send = fetchFrom(recoveryQuestionsHandlers(store));
    const sent = RawListSchema.parse(await (await send(QUESTIONS)).json());
    expect(sent.user_recovery_questions.some((row) => 'answer' in row)).toBe(false);
    expect(ListSchema.parse(sent)).toEqual({ user_recovery_questions: recoveryQuestionsFixture() });
  });

  it('answers paging and other fields as any list does', async () => {
    const send = fetchFrom(recoveryQuestionsHandlers());
    expect((await send(`${QUESTIONS}?limit=10&sort_by=created_at&fields=id,question`)).status).toBe(200);
  });

  it('refuses a filter, sort or field naming the answer with its invalid field', async () => {
    const send = fetchFrom(recoveryQuestionsHandlers());
    const queries = ['answer=Rex', 'answer__eq=Rex', 'sort_by=answer', 'fields=id,answer'];
    const answers = await Promise.all(
      queries.map(async (query) => {
        const refused = await send(`${QUESTIONS}?${query}`);
        return { status: refused.status, body: RefusalSchema.parse(await refused.json()) };
      }),
    );
    expect(answers).toEqual(queries.map(() => ({ status: 422, body: { detail: { invalid_fields: ['answer'] } } })));
  });

  it('tells a query naming the answer from one that does not', () => {
    expect(asksForAnswer(new URLSearchParams('answer_hint=x&sort_by=question'))).toBe(false);
    expect(asksForAnswer(new URLSearchParams('fields=question, answer'))).toBe(true);
  });
});
