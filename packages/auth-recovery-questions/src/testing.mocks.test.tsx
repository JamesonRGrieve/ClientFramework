// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { useRecoveryQuestions } from './recoveryQuestionsApi';
import { renderRecoveryQuestions } from './testing.mocks';

function QuestionCount(): string {
  const { data } = useRecoveryQuestions();
  return data === undefined ? 'loading' : `${String(data.length)} questions`;
}

describe('renderRecoveryQuestions', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the recovery questions routes from the fixture', async () => {
    const view = renderRecoveryQuestions(<QuestionCount />);
    expect(await view.findByText('1 questions')).toBeInTheDocument();
  });

  it('answers from the store it is given', async () => {
    const view = renderRecoveryQuestions(<QuestionCount />, { questions: [] });
    expect(await view.findByText('0 questions')).toBeInTheDocument();
  });
});
