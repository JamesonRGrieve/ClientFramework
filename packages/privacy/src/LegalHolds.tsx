// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { shownTime, StaleWriteError, useClient } from 'zephyrex';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { SkeletonRows } from 'zephyrex/ui/skeleton';
import { Textarea } from 'zephyrex/ui/textarea';
import { type LegalHold, LegalHoldSchema, MAX_REASON, placeLegalHold, releaseLegalHold, useLegalHold } from './legalHoldApi';

/** A release refused because the hold changed or was replaced since it was read (412). */
export const STALE_HOLD = 'This hold changed since you opened it, so it was not released. It now shows as it stands.';

/** Who did it, and when: "by root, 7 Dec 2026, 14:00". */
const byWhen = (by: string | null | undefined, at: string | null | undefined): string =>
  [by === null || by === undefined || by === '' ? '' : `by ${by}`, shownTime(at)].filter((part) => part !== '').join(', ');

/** Where a user's data stands: held (since when, by whom, why), or not, with the last release. */
function HoldStatus({ hold }: { hold: LegalHold }): ReactElement {
  if (hold.held) {
    return (
      <p role='status' className='text-sm'>
        <span className='font-medium'>Under a legal hold</span> ({byWhen(hold.placed_by_user_id, hold.placed_at)}):{' '}
        {hold.reason}
      </p>
    );
  }
  return (
    <div role='status' className='grid gap-1 text-sm'>
      <p className='font-medium'>Not under a legal hold.</p>
      {hold.released_at !== null && hold.released_at !== undefined && (
        <p className='text-muted-foreground'>
          The last hold ({hold.reason}) was released {byWhen(hold.released_by_user_id, hold.released_at)}:{' '}
          {hold.release_reason}
        </p>
      )}
    </div>
  );
}

/** Place a hold on the user's data, or release the one in place; either needs a reason, which is audited. */
function HoldChange({
  hold,
  onChanged,
}: {
  hold: LegalHold;
  onChanged: (hold: LegalHold) => Promise<unknown>;
}): ReactElement {
  const client = useClient();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const releasing = hold.held;
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (reason.trim() === '') {
      setProblem(releasing ? 'Say why the hold is released.' : 'Say why the data is held.');
      return;
    }
    const fallback = releasing ? 'The hold could not be released.' : 'The hold could not be placed.';
    setPending(true);
    void (async (): Promise<void> => {
      try {
        const changed = await (releasing
          ? releaseLegalHold(client, hold, reason.trim())
          : placeLegalHold(client, hold.user_id, reason.trim()));
        setProblem(null);
        setReason('');
        await onChanged(changed);
      } catch (error) {
        if (error instanceof StaleWriteError) {
          // The reason typed is kept; the hold shows as it stands, to release again if still meant.
          setProblem(STALE_HOLD);
          const current = LegalHoldSchema.safeParse(error.current);
          if (current.success) {
            await onChanged(current.data);
          }
        } else {
          setProblem(error instanceof Error ? error.message : fallback);
        }
      } finally {
        setPending(false);
      }
    })();
  };
  return (
    <form onSubmit={submit} aria-label={releasing ? 'Release the hold' : 'Place a hold'} className='grid gap-2'>
      <Label htmlFor={reasonId}>{releasing ? 'Why it is released' : 'Why the data is held'}</Label>
      <Textarea
        id={reasonId}
        rows={2}
        maxLength={MAX_REASON}
        value={reason}
        placeholder={releasing ? 'The case is closed' : 'A subpoena, case number…'}
        onChange={(event) => setReason(event.target.value)}
      />
      <ProblemText>{problem}</ProblemText>
      <div>
        <Button type='submit' variant={releasing ? 'outline' : 'default'} disabled={pending}>
          {releasing ? 'Release the hold' : 'Place a hold'}
        </Button>
      </div>
    </form>
  );
}

/** One user's hold, as the server has it now. */
function UserHold({ userId }: { userId: string }): ReactElement {
  const hold = useLegalHold(userId);
  if (hold.error !== undefined) {
    return <LoadProblem what={`the hold on ${userId}`} error={hold.error} onRetry={async () => hold.mutate()} />;
  }
  if (hold.data === undefined) {
    return <SkeletonRows rows={2} label='Loading the hold' />;
  }
  return (
    <section aria-label={`Legal hold on ${userId}`} className='grid gap-4 rounded-md border p-4'>
      <HoldStatus hold={hold.data} />
      <HoldChange key={String(hold.data.held)} hold={hold.data} onChanged={async (changed) => hold.mutate(changed)} />
    </section>
  );
}

/**
 * Legal holds, for the server's root administrator: look a user up by id to see whether their data is
 * held, and place or release a hold. While one is in place nothing of theirs is erased or purged.
 */
export function LegalHolds(): ReactElement {
  const userIdField = useId();
  const [typed, setTyped] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const lookUp = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setUserId(typed.trim() === '' ? null : typed.trim());
  };
  return (
    <div className='grid gap-4'>
      <p className='max-w-prose text-sm text-muted-foreground'>
        While a user&apos;s data is under a legal hold, nothing of theirs is erased or purged, even on their own request.
        Placing and releasing a hold is recorded in the audit log.
      </p>
      <search>
        <form onSubmit={lookUp} className='flex flex-wrap items-end gap-2'>
          <div className='grid min-w-0 flex-1 gap-1'>
            <Label htmlFor={userIdField}>User ID</Label>
            <Input id={userIdField} value={typed} autoComplete='off' onChange={(event) => setTyped(event.target.value)} />
          </div>
          <Button type='submit' variant='outline' disabled={typed.trim() === ''}>
            Look up
          </Button>
        </form>
      </search>
      {userId !== null && <UserHold key={userId} userId={userId} />}
    </div>
  );
}
