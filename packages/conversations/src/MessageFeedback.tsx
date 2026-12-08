// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { type ConflictField, GuardedConflict, useClient, writeProblem } from 'zephyrex';
import { type Feedback, rateMessage, useFeedbackActions, useMyFeedback } from './feedbackApi';

const RATING_FAILURE = 'Your rating could not be saved.';

/** A rating as the user said it. */
export const ratingLabel = (positive: boolean | null | undefined): string =>
  positive === true ? 'Helpful' : positive === false ? 'Not helpful' : 'No rating';

const CONFLICT_FIELDS: readonly ConflictField<Feedback>[] = [
  { key: 'positive', label: 'Rating', format: ({ positive }) => ratingLabel(positive) },
];

/**
 * Rate an agent's message helpful or not. Choosing the other rating changes it; choosing the one
 * given withdraws it. Each change is held to the rating as it was loaded. Until the user's ratings
 * have loaded the buttons are disabled, so a rating already given is never posted again; when they
 * fail to load, the failure shows with a retry above the disabled buttons.
 */
export function MessageFeedback({ messageId }: { messageId: string }): ReactElement {
  const client = useClient();
  const { data: loaded, error, mutate: retry } = useMyFeedback();
  const given = loaded ?? [];
  const { update, remove } = useFeedbackActions();
  const [problem, setProblem] = useState<string | null>(null);
  const mine = given.find(({ message_id: id }) => id === messageId);

  const settle = async (rating: Promise<boolean | undefined>): Promise<void> => {
    setProblem(await writeProblem(rating, RATING_FAILURE));
  };
  const rate = (positive: boolean): void => {
    setProblem(null);
    if (mine === undefined) {
      void settle(
        (async (): Promise<undefined> => {
          await rateMessage(client, messageId, positive);
          return undefined;
        })(),
      );
    } else if (mine.positive === positive) {
      void settle(remove.save(mine, {}));
    } else {
      void settle(update.save(mine, { positive }));
    }
  };

  return (
    <div className='grid gap-1'>
      {error !== undefined && <LoadProblem what='your rating' error={error} onRetry={retry} />}
      <fieldset className='flex gap-1' disabled={loaded === undefined}>
        <legend className='sr-only'>Rate this reply</legend>
        {[true, false].map((positive) => (
          <Button
            key={String(positive)}
            type='button'
            size='sm'
            variant={mine?.positive === positive ? 'secondary' : 'ghost'}
            aria-pressed={mine?.positive === positive}
            onClick={() => rate(positive)}
          >
            {ratingLabel(positive)}
          </Button>
        ))}
      </fieldset>
      <GuardedConflict
        action={update}
        fields={CONFLICT_FIELDS}
        onResolve={(writing) => {
          void settle(writing);
        }}
      />
      <GuardedConflict
        action={remove}
        applyLabel='Withdraw anyway'
        onResolve={(writing) => {
          void settle(writing);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}
