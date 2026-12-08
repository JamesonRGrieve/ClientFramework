// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useCallback, useId, useRef, useState } from 'react';
import { GuardedConflict, useClient, useGuardedSave, useUser, writeProblem } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type RecoveryQuestion,
  RecoveryQuestionSchema,
  recoveryQuestionsApi,
  useRecoveryQuestions,
} from './recoveryQuestionsApi';

const CHANGE_FAILURE = 'The question could not be changed.';
const REMOVE_FAILURE = 'The question could not be removed.';

/** What the form holds: a question and its answer, both needed before it is sent. */
interface Draft {
  question: string;
  answer: string;
}

const EMPTY: Draft = { question: '', answer: '' };

/** Why `draft` can't be sent yet, or null when it can. */
export function draftProblem(draft: Draft): string | null {
  if (draft.question.trim() === '') {
    return 'Write the question.';
  }
  return draft.answer.trim() === '' ? 'Write the answer.' : null;
}

/**
 * The question and answer fields. The answer is never shown back once saved, so changing a question
 * always takes its answer again.
 */
function QuestionForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  submitLabel: string;
  onSubmit: (draft: Draft) => Promise<string | null>;
  onCancel?: () => void;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const invalid = draftProblem(draft);
    if (invalid !== null) {
      setProblem(invalid);
      return;
    }
    setBusy(true);
    void (async (): Promise<void> => {
      const failed = await onSubmit({ question: draft.question.trim(), answer: draft.answer });
      setProblem(failed);
      setBusy(false);
      if (failed === null) {
        setDraft(EMPTY);
      }
    })();
  };
  return (
    <form className='grid gap-3' onSubmit={submit} aria-label={submitLabel}>
      <div className='grid gap-1.5'>
        <Label htmlFor={`${id}-question`}>Question</Label>
        <Input
          id={`${id}-question`}
          value={draft.question}
          onChange={(event) => setDraft({ ...draft, question: event.target.value })}
        />
      </div>
      <div className='grid gap-1.5'>
        <Label htmlFor={`${id}-answer`}>Answer</Label>
        <Input
          id={`${id}-answer`}
          type='password'
          autoComplete='off'
          value={draft.answer}
          onChange={(event) => setDraft({ ...draft, answer: event.target.value })}
        />
        <p className='text-xs text-muted-foreground'>
          Capitals and extra spaces don’t matter. It is stored only as a hash and never shown again.
        </p>
      </div>
      <ProblemText>{problem}</ProblemText>
      <div className='flex flex-wrap gap-2'>
        <Button type='submit' size='sm' disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel !== undefined && (
          <Button type='button' size='sm' variant='ghost' disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** One set question: shown, changed (question and a new answer) or removed. */
function QuestionRow({ question }: { question: RecoveryQuestion }): ReactElement {
  const client = useClient();
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The answer typed with a change. It is write-only, so not part of the row a conflict holds; a
  // change saved anyway over the question as it is now sends it again.
  const answer = useRef('');
  const change = useGuardedSave(
    useCallback(
      async (seen: RecoveryQuestion, changes: Partial<RecoveryQuestion>): Promise<RecoveryQuestion> =>
        recoveryQuestionsApi.update(client, seen, { question: changes.question ?? seen.question, answer: answer.current }),
      [client],
    ),
    RecoveryQuestionSchema,
  );
  const removal = useGuardedSave(
    useCallback(async (seen: RecoveryQuestion): Promise<void> => recoveryQuestionsApi.remove(client, seen), [client]),
    RecoveryQuestionSchema,
  );
  // Closes the form once written, or once refused as stale: the list then shows the question as it
  // is now, with the user's change held beside it.
  const save = async (draft: Draft): Promise<string | null> => {
    answer.current = draft.answer;
    const failed = await writeProblem(change.save(question, { question: draft.question }), CHANGE_FAILURE);
    if (failed === null) {
      setEditing(false);
    }
    return failed;
  };
  const settle = (writing: Promise<unknown>, fallback: string): void => {
    setBusy(true);
    void (async (): Promise<void> => {
      setProblem(await writeProblem(writing, fallback));
      setBusy(false);
    })();
  };
  const remove = (): void => {
    settle(removal.save(question, {}), REMOVE_FAILURE);
  };
  return (
    <li className='grid gap-3 p-4' aria-label={question.question}>
      {editing ? (
        <QuestionForm
          initial={{ question: question.question, answer: '' }}
          submitLabel='Save the question'
          onSubmit={save}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <span className='font-medium [overflow-wrap:anywhere]'>{question.question}</span>
          <div className='flex gap-2'>
            <Button type='button' size='sm' variant='outline' disabled={busy} onClick={() => setEditing(true)}>
              Change
            </Button>
            <Button
              type='button'
              size='sm'
              variant='outline'
              className='text-destructive'
              disabled={busy}
              aria-label={`Remove ${question.question}`}
              onClick={remove}
            >
              Remove
            </Button>
          </div>
        </div>
      )}
      <GuardedConflict
        action={change}
        applyLabel='Save mine anyway'
        onResolve={(writing) => {
          settle(writing, CHANGE_FAILURE);
        }}
      />
      <GuardedConflict
        action={removal}
        applyLabel='Remove anyway'
        onResolve={(writing) => {
          settle(writing, REMOVE_FAILURE);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** The account security section where the user sets the questions that can recover their account. */
export function RecoveryQuestions(): ReactElement {
  const client = useClient();
  const user = useUser();
  const questions = useRecoveryQuestions();
  const all = questions.data ?? [];
  const add = async (draft: Draft): Promise<string | null> => {
    const userId = user.data?.id;
    if (userId === undefined) {
      return 'Your account is still loading. Try again in a moment.';
    }
    return writeProblem(
      recoveryQuestionsApi.create(client, { user_id: userId, ...draft }),
      'The question could not be added.',
    );
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recovery questions</CardTitle>
        <CardDescription>Questions only you can answer, asked to prove it is you if you lose access.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        {questions.error !== undefined && (
          <LoadProblem what='your recovery questions' error={questions.error} onRetry={async () => questions.mutate()} />
        )}
        {questions.error === undefined && all.length === 0 && (
          <ListStatus loading={questions.data === undefined}>No questions set yet.</ListStatus>
        )}
        {all.length > 0 && (
          <ul aria-label='Your recovery questions' className='divide-y rounded-md border'>
            {all.map((question) => (
              <QuestionRow key={question.id} question={question} />
            ))}
          </ul>
        )}
        <QuestionForm initial={EMPTY} submitLabel='Add the question' onSubmit={add} />
      </CardContent>
    </Card>
  );
}
