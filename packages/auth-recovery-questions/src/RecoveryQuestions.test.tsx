// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { FIXTURE_USER, recoveryQuestionsFixture, type RecoveryQuestionsStore } from './recoveryQuestions.mocks';
import { draftProblem, RecoveryQuestions } from './RecoveryQuestions';
import { renderRecoveryQuestions } from './testing.mocks';

const SAVE_QUESTION = 'Save the question';

const FIRST_PET = 'First pet?';
const FIRST_DOG = 'First dog?';
const PET_NAME = 'Rex';
const STREET = 'Street you grew up on?';
const ADD_QUESTION = 'Add the question';
const QUESTION_FIELD = 'Question';
const ANSWER_FIELD = 'Answer';

describe('draftProblem', () => {
  it('needs both the question and its answer', () => {
    expect(draftProblem({ question: ' ', answer: PET_NAME })).toBe('Write the question.');
    expect(draftProblem({ question: FIRST_PET, answer: '' })).toBe('Write the answer.');
    expect(draftProblem({ question: FIRST_PET, answer: PET_NAME })).toBeNull();
  });
});

describe('RecoveryQuestions', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('lists the questions set, never their answers', async () => {
    const view = renderRecoveryQuestions(<RecoveryQuestions />);
    const list = await view.findByRole('list', { name: 'Your recovery questions' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual([FIRST_PET]);
  });

  it('adds a question for the signed-in user, with its answer', async () => {
    const store: RecoveryQuestionsStore = { questions: [] };
    const user = userEvent.setup();
    const view = renderRecoveryQuestions(<RecoveryQuestions />, store);
    expect(await view.findByText('No questions set yet.')).toBeInTheDocument();
    const form = view.getByRole('form', { name: ADD_QUESTION });
    await user.type(within(form).getByLabelText(QUESTION_FIELD), STREET);
    await user.click(within(form).getByRole('button', { name: ADD_QUESTION }));
    expect(within(form).getByText('Write the answer.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText(ANSWER_FIELD), 'Elm');
    await user.click(within(form).getByRole('button', { name: ADD_QUESTION }));
    await vi.waitFor(() => {
      expect(store.questions).toEqual([
        expect.objectContaining({ user_id: FIXTURE_USER.id, question: STREET, answer: 'Elm' }),
      ]);
    });
    expect(await view.findByRole('listitem', { name: STREET })).toBeInTheDocument();
  });

  it('changes a question, taking its answer again', async () => {
    const store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() };
    const user = userEvent.setup();
    const view = renderRecoveryQuestions(<RecoveryQuestions />, store);
    const row = await view.findByRole('listitem', { name: FIRST_PET });
    await user.click(within(row).getByRole('button', { name: 'Change' }));
    const form = within(row).getByRole('form', { name: SAVE_QUESTION });
    expect(within(form).getByLabelText(ANSWER_FIELD)).toHaveValue('');
    await user.clear(within(form).getByLabelText(QUESTION_FIELD));
    await user.type(within(form).getByLabelText(QUESTION_FIELD), FIRST_DOG);
    await user.type(within(form).getByLabelText(ANSWER_FIELD), PET_NAME);
    await user.click(within(form).getByRole('button', { name: SAVE_QUESTION }));
    await vi.waitFor(() => {
      expect(store.questions).toEqual([expect.objectContaining({ id: 'rq-1', question: FIRST_DOG, answer: PET_NAME })]);
    });
    expect(await view.findByRole('listitem', { name: FIRST_DOG })).toBeInTheDocument();
  });

  it('holds a change to a question changed elsewhere, and saves it over the new one only when asked', async () => {
    const store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() };
    const user = userEvent.setup();
    const view = renderRecoveryQuestions(<RecoveryQuestions />, store);
    const row = await view.findByRole('listitem', { name: FIRST_PET });
    // Changed in another tab after this page read it.
    store.questions = store.questions.map((question) => ({
      ...question,
      question: STREET,
      updated_at: '2026-12-02T09:00:00',
    }));
    await user.click(within(row).getByRole('button', { name: 'Change' }));
    const form = within(row).getByRole('form', { name: SAVE_QUESTION });
    await user.clear(within(form).getByLabelText(QUESTION_FIELD));
    await user.type(within(form).getByLabelText(QUESTION_FIELD), FIRST_DOG);
    await user.type(within(form).getByLabelText(ANSWER_FIELD), PET_NAME);
    await user.click(within(form).getByRole('button', { name: SAVE_QUESTION }));
    expect(await view.findByText('Someone changed this after you opened it')).toBeInTheDocument();
    expect(await view.findByRole('listitem', { name: STREET })).toBeInTheDocument();
    expect(store.questions).toEqual([expect.objectContaining({ question: STREET })]);
    await user.click(view.getByRole('button', { name: 'Save mine anyway' }));
    await vi.waitFor(() => {
      expect(store.questions).toEqual([expect.objectContaining({ id: 'rq-1', question: FIRST_DOG, answer: PET_NAME })]);
    });
  });

  it('removes a question changed elsewhere only when asked again', async () => {
    const store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() };
    const user = userEvent.setup();
    const view = renderRecoveryQuestions(<RecoveryQuestions />, store);
    await view.findByRole('listitem', { name: FIRST_PET });
    store.questions = store.questions.map((question) => ({ ...question, updated_at: '2026-12-02T09:00:00' }));
    await user.click(view.getByRole('button', { name: 'Remove First pet?' }));
    await user.click(await view.findByRole('button', { name: 'Remove anyway' }));
    await vi.waitFor(() => {
      expect(store.questions).toEqual([]);
    });
  });

  it('removes a question', async () => {
    const store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() };
    const user = userEvent.setup();
    const view = renderRecoveryQuestions(<RecoveryQuestions />, store);
    await user.click(await view.findByRole('button', { name: 'Remove First pet?' }));
    await vi.waitFor(() => {
      expect(store.questions).toEqual([]);
    });
    expect(await view.findByText('No questions set yet.')).toBeInTheDocument();
  });
});
