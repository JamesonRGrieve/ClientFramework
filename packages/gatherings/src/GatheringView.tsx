// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useState } from 'react';
import { useClient } from 'zephyrex';
import { Button } from 'zephyrex/ui/button';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { GuestPanel } from './GuestPanel';
import { gatheringsApi, settle, useGathering } from './gatheringsApi';
import { type Gathering, type GatheringPerson, gatheringIcs, isClosed, whenLabel } from './gatheringsModel';
import { HostPanel, nameOf } from './HostPanel';

export interface GatheringViewProps {
  id: string;
  /** People the app knows: whom the host may invite, and how guests are named. */
  people: readonly GatheringPerson[];
  /** Called after any change, so a list of gatherings can read itself again. */
  onChanged?: () => void;
}

/** The gathering's counts in words: who is going, waiting, unsure, not going, and not yet answered. */
function countsLabel({ counts, capacity }: Gathering): string {
  const going =
    capacity === null || capacity === undefined
      ? `${String(counts.going)} going`
      : `${String(counts.going)} of ${String(capacity)} places taken`;
  return [
    going,
    `${String(counts.waiting)} waiting`,
    `${String(counts.maybe)} maybe`,
    `${String(counts.no)} can’t go`,
    `${String(counts.unanswered)} not answered`,
  ].join(', ');
}

/** Putting it in the user's connected calendar, where it follows changes, or a file for any other calendar. */
function AddToCalendar({ gathering, onBooked }: { gathering: Gathering; onBooked: () => void }): ReactElement {
  const client = useClient();
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const file = `data:text/calendar;charset=utf-8,${encodeURIComponent(gatheringIcs(gathering))}`;

  const book = async (): Promise<void> => {
    const booking = await settle(gatheringsApi.book(client, gathering), 'It could not be added to your calendar.');
    setProblem(booking.ok ? null : booking.problem);
    if (booking.ok) {
      setSaid(
        booking.value.booked.length > 0
          ? 'It is in your calendar, and it will follow any change.'
          : 'You have no connected calendar that takes it. Download the file instead: that copy will not follow changes.',
      );
    }
    onBooked();
  };

  return (
    <div className='grid gap-2'>
      <div className='flex flex-wrap items-center gap-2'>
        {gathering.in_your_calendar ? (
          <span className='text-sm'>It is in your calendar.</span>
        ) : (
          <Button type='button' variant='outline' onClick={() => void book()}>
            Add to calendar
          </Button>
        )}
        <a href={file} download={`${gathering.title}.ics`} className='text-sm underline underline-offset-4'>
          Download for another calendar
        </a>
      </div>
      {said !== null && (
        <p role='status' className='text-sm'>
          {said}
        </p>
      )}
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** One gathering: when and where, its counts, and the host's or the guest's side of it. */
export function GatheringView({ id, people, onChanged }: GatheringViewProps): ReactElement {
  const { data: gathering, error, mutate } = useGathering(id);
  if (error !== undefined) {
    return <LoadProblem what='the gathering' error={error} onRetry={async () => mutate()} />;
  }
  if (gathering === undefined) {
    return <p className='text-sm text-muted-foreground'>Loading the gathering…</p>;
  }
  const ended = isClosed(gathering);
  const changed = (next?: Gathering): void => {
    void (next === undefined ? mutate() : mutate(next, { revalidate: false }));
    onChanged?.();
  };
  const you = gathering.you ?? null;

  return (
    <section aria-labelledby={`gathering-${gathering.id}`} className='grid gap-4 rounded-lg border p-4'>
      <div className='grid gap-1'>
        <h2 id={`gathering-${gathering.id}`} className='text-lg font-semibold'>
          {gathering.title}
        </h2>
        <p className='text-sm'>{whenLabel(gathering)}</p>
        {(gathering.place ?? '') !== '' && <p className='text-sm'>{gathering.place}</p>}
        <p className='text-sm text-muted-foreground'>
          {you === null ? 'You are the host.' : `Hosted by ${nameOf(people, gathering.host_id)}.`}
        </p>
        {(gathering.cancelled_at ?? null) !== null && (
          <p className='text-sm font-medium text-destructive'>It was called off.</p>
        )}
        {(gathering.details ?? '') !== '' && <p className='whitespace-pre-line text-sm'>{gathering.details}</p>}
        <p className='text-sm text-muted-foreground'>{countsLabel(gathering)}</p>
      </div>
      {!ended && <AddToCalendar gathering={gathering} onBooked={() => changed()} />}
      {you === null ? (
        <HostPanel gathering={gathering} people={people} ended={ended} onChanged={changed} />
      ) : (
        <GuestPanel gathering={gathering} you={you} ended={ended} onChanged={changed} />
      )}
    </section>
  );
}
