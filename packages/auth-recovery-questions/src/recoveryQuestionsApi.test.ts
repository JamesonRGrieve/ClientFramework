// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { etagOf, ZephyrexClient } from 'zephyrex';
import { loaded, testConfig, withSession } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import {
  FIXTURE_USER,
  FIXTURE_VERSION,
  recoveryQuestionsFixture,
  recoveryQuestionsHandlers,
  type RecoveryQuestionsStore,
} from './recoveryQuestions.mocks';
import {
  RECOVERY_QUESTIONS_ENDPOINT,
  RecoveryQuestionSchema,
  recoveryQuestionsApi,
  useRecoveryQuestions,
} from './recoveryQuestionsApi';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const STREET = 'First street?';

describe('recovery questions API', () => {
  let store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() };
  let calls: Call[] = [];
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
    store = { questions: recoveryQuestionsFixture() };
    const recording = recordingFetch(recoveryQuestionsHandlers(store));
    calls = recording.calls;
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('names the user’s own questions under the user routes', () => {
    expect(RECOVERY_QUESTIONS_ENDPOINT).toBe('/v1/user/recovery-questions');
  });

  it('lists the questions set, with no answer and nothing in the query', async () => {
    const questions = await loaded(() => useRecoveryQuestions());
    expect(questions.map(({ question }) => question)).toEqual(['First pet?']);
    const listed = calls.map(({ url }) => new URL(url)).filter((url) => url.pathname === RECOVERY_QUESTIONS_ENDPOINT);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every((url) => !url.search.includes('answer'))).toBe(true);
  });

  it('drops an answer the server sends back, so none reaches the cache', async () => {
    const [first] = recoveryQuestionsFixture();
    expect(RecoveryQuestionSchema.parse({ ...first, answer: 'Rex' })).not.toHaveProperty('answer');
    // The mock answers a write with the row as stored, answer included.
    const created = await recoveryQuestionsApi.create(client, {
      user_id: FIXTURE_USER.id,
      question: STREET,
      answer: 'Elm',
    });
    expect(store.questions.at(-1)).toMatchObject({ answer: 'Elm' });
    expect(created).not.toHaveProperty('answer');
  });

  it('sets a question with its answer, changes one against its version as loaded, and removes it against the changed one', async () => {
    const first = rowOf(recoveryQuestionsFixture(), 'rq-1');
    await recoveryQuestionsApi.create(client, { user_id: FIXTURE_USER.id, question: STREET, answer: 'Elm' });
    // As the form sends it: the question with its new answer (write-only, so not a field of the row).
    const draft = { question: 'First pet?', answer: 'Rex' };
    const changed = await recoveryQuestionsApi.update(client, first, draft);
    await recoveryQuestionsApi.remove(client, changed);
    const asLoaded = etagOf({ created_at: FIXTURE_VERSION, updated_at: null });
    expect(writesOf(calls).map(([method, path, , ifMatch]) => [method, path, ifMatch])).toEqual([
      ['POST', RECOVERY_QUESTIONS_ENDPOINT, null],
      ['PUT', `${RECOVERY_QUESTIONS_ENDPOINT}/rq-1`, asLoaded],
      ['DELETE', `${RECOVERY_QUESTIONS_ENDPOINT}/rq-1`, etagOf(changed)],
    ]);
    expect(writesOf(calls)[0]?.[2]).toBe(
      JSON.stringify({ user_recovery_question: { user_id: FIXTURE_USER.id, question: STREET, answer: 'Elm' } }),
    );
  });
});
