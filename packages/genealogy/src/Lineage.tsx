// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { type Segment, SegmentedControl } from 'zephyrex/ui/segmented-control';
import Link from 'next/link.js';
import { type ReactElement, useId, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ANCESTRY_ROLES, type LineageDirection, type Person, useLineage } from './genealogyApi';
import { byGeneration, generationTitle, lifeSpan, personName } from './people';
import { personPath } from './routes';

const MOST_GENERATIONS_OFFERED = 5;
/** The generations choice that sets no limit. */
const ALL = 'all';
const GENERATION_SEGMENTS: readonly Segment<string>[] = [
  { value: ALL, label: 'All' },
  ...Array.from({ length: MOST_GENERATIONS_OFFERED }, (_, index) => ({
    value: String(index + 1),
    label: String(index + 1),
  })),
];
const DIRECTIONS: readonly Segment<LineageDirection>[] = [
  { value: 'ancestors', label: 'Ancestors' },
  { value: 'descendants', label: 'Descendants' },
];

/** A person's family tree up (ancestors) or down (descendants), generation by generation. */
export function Lineage({ person, people }: { person: Person; people: Person[] }): ReactElement {
  const ids = { direction: useId(), generations: useId() };
  const [direction, setDirection] = useState<LineageDirection>('ancestors');
  const [generations, setGenerations] = useState<number | undefined>(undefined);
  const [roles, setRoles] = useState<string[]>([]);
  const lineage = useLineage(person.id, direction, { generations, roles });
  const groups = lineage.data === undefined ? [] : byGeneration(lineage.data);
  const lookup = new Map(people.map((candidate) => [candidate.id, candidate]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Family tree</CardTitle>
        <CardDescription>{personName(person)}’s ancestors or descendants, nearest generation first.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        <div className='flex flex-wrap items-end gap-3'>
          <fieldset className='grid min-w-0 gap-1.5'>
            <legend id={ids.direction} className='mb-1.5 text-sm font-medium'>
              Show
            </legend>
            <SegmentedControl labelledBy={ids.direction} options={DIRECTIONS} value={direction} onChange={setDirection} />
          </fieldset>
          <fieldset className='grid min-w-0 gap-1.5'>
            <legend id={ids.generations} className='mb-1.5 text-sm font-medium'>
              Generations
            </legend>
            <SegmentedControl
              labelledBy={ids.generations}
              options={GENERATION_SEGMENTS}
              value={generations === undefined ? ALL : String(generations)}
              onChange={(choice) => setGenerations(choice === ALL ? undefined : Number(choice))}
            />
          </fieldset>
          <fieldset className='flex flex-wrap gap-3 text-sm'>
            <legend className='mb-1 text-sm font-medium'>Through parents who are (all when none is ticked)</legend>
            {ANCESTRY_ROLES.map((role) => (
              <label key={role} className='flex items-center gap-1.5 capitalize'>
                <input
                  type='checkbox'
                  className='size-4 accent-primary'
                  checked={roles.includes(role)}
                  onChange={(event) =>
                    setRoles(event.target.checked ? [...roles, role] : roles.filter((chosen) => chosen !== role))
                  }
                />
                {role.replaceAll('_', ' ')}
              </label>
            ))}
          </fieldset>
        </div>
        {lineage.error !== undefined && (
          <LoadProblem what='the family tree' error={lineage.error} onRetry={lineage.mutate} />
        )}
        {lineage.error === undefined && groups.length === 0 && (
          <ListStatus loading={lineage.isLoading}>{`No ${direction} are recorded for ${personName(person)}.`}</ListStatus>
        )}
        {groups.map(({ generation, personIds }) => (
          <section key={generation} aria-label={generationTitle(generation, direction)} className='grid gap-2'>
            <h3 className='text-sm font-medium'>{generationTitle(generation, direction)}</h3>
            <ul className='flex flex-wrap gap-2'>
              {personIds.map((relativeId) => {
                const relative = lookup.get(relativeId);
                return (
                  <li key={relativeId}>
                    <Link href={personPath(relativeId)} className='block rounded-md border px-3 py-2 text-sm hover:bg-muted'>
                      <span className='font-medium'>{personName(relative)}</span>
                      {relative !== undefined && lifeSpan(relative) !== '' && (
                        <span className='block text-muted-foreground'>{lifeSpan(relative)}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
