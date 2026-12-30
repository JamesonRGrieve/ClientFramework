// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useState } from 'react';
import { useClient } from 'zephyrex';
import { Button } from 'zephyrex/ui/button';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { GatheringForm } from './GatheringForm';
import { detailsOf, gatheringsApi, settle } from './gatheringsApi';
import { type Gathering, type GatheringPerson, LIMITS, standing, whenLabel } from './gatheringsModel';

interface HostPanelProps {
  gathering: Gathering;
  /** People the host may invite, as the app knows them; also how guests are named. */
  people: readonly GatheringPerson[];
  /** Whether it is over or called off: then no one more is invited and no time is accepted. */
  ended: boolean;
  /** Shows the gathering as the server now answers it (or reads it again when a write failed). */
  onChanged: (gathering?: Gathering) => void;
}

/** A guest's name as the app knows them. */
export const nameOf = (people: readonly GatheringPerson[], userId: string): string =>
  people.find(({ id }) => id === userId)?.name ?? 'Someone you can no longer see';

/** The host's side of a gathering: who answered what, inviting more, other times proposed, and changing or calling it off. */
export function HostPanel({ gathering, people, ended, onChanged }: HostPanelProps): ReactElement {
  const client = useClient();
  const [problem, setProblem] = useState<string | null>(null);
  const [toInvite, setToInvite] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [callingOff, setCallingOff] = useState(false);
  const invited = new Set(gathering.guests.map(({ user_id: id }) => id));
  const others = people.filter(({ id }) => !invited.has(id));
  const pending = gathering.proposals.filter(({ status }) => status === 'pending');

  /** Sends a change; shows the gathering as it now stands, or why it was refused (and reads it again). */
  const act = (writing: Promise<Gathering>, fallback: string, after?: () => void): void => {
    void (async (): Promise<void> => {
      const done = await settle(writing, fallback);
      setProblem(done.ok ? null : done.problem);
      if (done.ok) {
        after?.();
      }
      onChanged(done.ok ? done.value : undefined);
    })();
  };

  return (
    <div className='grid gap-4'>
      {gathering.guests.length === 0 ? (
        <p className='text-sm text-muted-foreground'>No one is invited yet.</p>
      ) : (
        <ul aria-label='Guests' className='divide-y rounded-md border'>
          {gathering.guests.map((guest) => (
            <li key={guest.user_id} className='flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm'>
              <span>
                <span className='font-medium'>{nameOf(people, guest.user_id)}</span>: {standing(guest)}
                {(guest.note ?? '') !== '' && <span className='block text-muted-foreground'>“{guest.note}”</span>}
              </span>
              {!ended && (
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  aria-label={`Uninvite ${nameOf(people, guest.user_id)}`}
                  onClick={() =>
                    act(gatheringsApi.uninvite(client, gathering, guest.user_id), 'They could not be uninvited.')
                  }
                >
                  Uninvite
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!ended && others.length > 0 && gathering.guests.length < LIMITS.guests && (
        <fieldset className='grid gap-1'>
          <legend className='text-sm font-medium'>Invite more</legend>
          {others.map((person) => (
            <label key={person.id} className='flex items-center gap-2 text-sm'>
              <input
                type='checkbox'
                checked={toInvite.has(person.id)}
                onChange={(event) => {
                  const next = new Set(toInvite);
                  if (event.target.checked) {
                    next.add(person.id);
                  } else {
                    next.delete(person.id);
                  }
                  setToInvite(next);
                }}
              />
              {person.name}
            </label>
          ))}
          <div>
            <Button
              type='button'
              variant='outline'
              disabled={toInvite.size === 0}
              onClick={() =>
                act(gatheringsApi.invite(client, gathering, [...toInvite]), 'They could not be invited.', () =>
                  setToInvite(new Set()),
                )
              }
            >
              Invite
            </Button>
          </div>
        </fieldset>
      )}
      {pending.length > 0 && (
        <ul aria-label='Other times proposed' className='grid gap-2'>
          {pending.map((proposal) => (
            <li key={proposal.id} className='grid gap-1 rounded-md border px-3 py-2 text-sm'>
              <span>
                <span className='font-medium'>{nameOf(people, proposal.user_id)}</span> proposes {whenLabel(proposal)}
              </span>
              {(proposal.note ?? '') !== '' && <span className='text-muted-foreground'>“{proposal.note}”</span>}
              {!ended && (
                <span className='flex gap-2'>
                  <Button
                    type='button'
                    size='sm'
                    onClick={() =>
                      act(
                        gatheringsApi.answerProposal(client, gathering, proposal.id, true),
                        'The time could not be accepted.',
                      )
                    }
                  >
                    Accept this time
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    onClick={() =>
                      act(gatheringsApi.answerProposal(client, gathering, proposal.id, false), 'It could not be declined.')
                    }
                  >
                    Decline
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && !ended && (
        <p className='text-sm text-muted-foreground'>Accepting a time moves the gathering and asks everyone again.</p>
      )}
      {(gathering.cancelled_at ?? null) !== null && gathering.calendars_failed > 0 && (
        <div className='flex flex-wrap items-center gap-2 text-sm'>
          <span>
            {gathering.calendars_failed === 1
              ? 'One calendar still shows it: it could not be told it was called off.'
              : `${String(gathering.calendars_failed)} calendars still show it: they could not be told it was called off.`}
          </span>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() => act(gatheringsApi.cancel(client, gathering), 'The calendars could not be told.')}
          >
            Try the calendars again
          </Button>
        </div>
      )}
      <ProblemText>{problem}</ProblemText>
      {!ended && (
        <div className='flex flex-wrap gap-2'>
          <Button type='button' variant='outline' aria-expanded={editing} onClick={() => setEditing((open) => !open)}>
            Change the details
          </Button>
          {callingOff ? (
            <>
              <Button
                type='button'
                variant='destructive'
                onClick={() =>
                  act(gatheringsApi.cancel(client, gathering), 'It could not be called off.', () => setCallingOff(false))
                }
              >
                Yes, call it off
              </Button>
              <Button type='button' variant='ghost' onClick={() => setCallingOff(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button type='button' variant='ghost' onClick={() => setCallingOff(true)}>
              Call it off
            </Button>
          )}
        </div>
      )}
      {editing && !ended && (
        <GatheringForm
          key={gathering.updated_at ?? ''}
          initial={gathering}
          submitLabel='Save the details'
          onSubmit={async (values) => {
            const saved = await settle(gatheringsApi.change(client, gathering, detailsOf(values)), 'It could not be saved.');
            onChanged(saved.ok ? saved.value : undefined);
            if (!saved.ok) {
              throw new Error(saved.problem);
            }
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
