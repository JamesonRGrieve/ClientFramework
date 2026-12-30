// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useState } from 'react';
import { useClient } from 'zephyrex';
import { chipGroup } from 'zephyrex/hooks/chipKeys';
import { Button } from 'zephyrex/ui/button';
import { ChoiceChip } from 'zephyrex/ui/choice-chip';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { PageHeader } from 'zephyrex/ui/page-header';
import { GatheringForm } from './GatheringForm';
import { gatheringsApi, useMyGatherings } from './gatheringsApi';
import { type Gathering, type GatheringPerson, standing, whenLabel } from './gatheringsModel';
import { GatheringView } from './GatheringView';

export interface GatheringsPageProps {
  /** People the app lets the user invite: their account ids and names. */
  people?: readonly GatheringPerson[];
}

const NO_PEOPLE: readonly GatheringPerson[] = [];

/** How the list shows where the user stands on a gathering. */
function standingOf(gathering: Gathering): string {
  if ((gathering.cancelled_at ?? null) !== null) {
    return 'Called off';
  }
  const you = gathering.you ?? null;
  return you === null ? 'You host' : standing(you);
}

/** The user's gatherings, hosted or invited to: making one, and answering or running each. */
export function GatheringsPage({ people = NO_PEOPLE }: GatheringsPageProps): ReactElement {
  const client = useClient();
  const [past, setPast] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const { data: gatherings, error, mutate } = useMyGatherings(past);

  return (
    <div className='grid gap-6'>
      <PageHeader title='Gatherings' description='Events you host or are invited to.' />
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div role='radiogroup' aria-label='Which gatherings' ref={chipGroup} className='flex gap-2'>
          <ChoiceChip checked={!past} onClick={() => setPast(false)}>
            To come
          </ChoiceChip>
          <ChoiceChip checked={past} onClick={() => setPast(true)}>
            Past
          </ChoiceChip>
        </div>
        <Button type='button' aria-expanded={making} onClick={() => setMaking((open) => !open)}>
          New gathering
        </Button>
      </div>
      {making && (
        <GatheringForm
          people={people}
          submitLabel='Make the gathering'
          onSubmit={async (gathering) => {
            const made = await gatheringsApi.create(client, gathering);
            setMaking(false);
            setPast(false);
            setChosen(made.id);
            await mutate();
          }}
        />
      )}
      {error !== undefined && <LoadProblem what='your gatherings' error={error} onRetry={async () => mutate()} />}
      {gatherings?.length === 0 && (
        <p className='text-sm text-muted-foreground'>{past ? 'No gatherings have ended yet.' : 'Nothing to come yet.'}</p>
      )}
      {gatherings !== undefined && gatherings.length > 0 && (
        <ul aria-label='Your gatherings' className='divide-y rounded-md border'>
          {gatherings.map((gathering) => (
            <li key={gathering.id}>
              <button
                type='button'
                aria-current={chosen === gathering.id}
                className='grid w-full gap-0.5 px-4 py-3 text-left text-sm hover:bg-muted aria-[current=true]:bg-muted'
                onClick={() => setChosen(gathering.id)}
              >
                <span className='font-medium'>{gathering.title}</span>
                <span>{whenLabel(gathering)}</span>
                <span className='text-muted-foreground'>{standingOf(gathering)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen !== null && <GatheringView key={chosen} id={chosen} people={people} onChanged={() => void mutate()} />}
    </div>
  );
}
