// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { Button } from 'zephyrex/ui/button';
import { Input } from 'zephyrex/ui/input';
import { Label } from 'zephyrex/ui/label';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Textarea } from 'zephyrex/ui/textarea';
import { type NewGathering, settle } from './gatheringsApi';
import { fromLocalInput, type Gathering, type GatheringPerson, LIMITS, toLocalInput } from './gatheringsModel';

export interface GatheringFormProps {
  /** The gathering being changed; none for a new one. */
  initial?: Gathering;
  /** People the host may invite, as the app knows them; only a new gathering picks them here. */
  people?: readonly GatheringPerson[];
  submitLabel: string;
  /** Sends the gathering; a refusal is shown under the form. */
  onSubmit: (gathering: NewGathering) => Promise<unknown>;
}

const blankToNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/** What the form holds, as the host typed it. */
function draftOf(
  initial: Gathering | undefined,
): Record<'title' | 'place' | 'details' | 'starts' | 'ends' | 'capacity', string> {
  return {
    title: initial?.title ?? '',
    place: initial?.place ?? '',
    details: initial?.details ?? '',
    starts: initial === undefined ? '' : toLocalInput(initial.starts_at),
    ends: initial === undefined ? '' : toLocalInput(initial.ends_at),
    capacity: initial?.capacity === null || initial?.capacity === undefined ? '' : String(initial.capacity),
  };
}

/** Why the draft can't be sent, in the host's words; null when it can. */
function draftProblem(draft: ReturnType<typeof draftOf>): string | null {
  if (draft.title.trim() === '') {
    return 'Give it a title.';
  }
  if (draft.starts === '' || draft.ends === '') {
    return 'Say when it starts and ends.';
  }
  if (new Date(draft.ends).getTime() <= new Date(draft.starts).getTime()) {
    return 'It has to end after it starts.';
  }
  if (draft.capacity !== '' && !(Number.isInteger(Number(draft.capacity)) && Number(draft.capacity) >= 1)) {
    return 'Places is a whole number, at least 1, or blank for no limit.';
  }
  return null;
}

/** The title, place, time and places of a gathering, and for a new one, whom to invite. */
export function GatheringForm({ initial, people, submitLabel, onSubmit }: GatheringFormProps): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [seeEachOther, setSeeEachOther] = useState(initial?.guests_see_each_other ?? false);
  const [invited, setInvited] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field =
    (key: keyof typeof draft) =>
    (event: { target: { value: string } }): void => {
      setDraft((current) => ({ ...current, [key]: event.target.value }));
      setProblem(null);
    };

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const refused = draftProblem(draft);
    if (refused !== null) {
      setProblem(refused);
      return;
    }
    setBusy(true);
    const sending = onSubmit({
      title: draft.title.trim(),
      place: blankToNull(draft.place),
      details: blankToNull(draft.details),
      starts_at: fromLocalInput(draft.starts),
      ends_at: fromLocalInput(draft.ends),
      capacity: draft.capacity === '' ? null : Number(draft.capacity),
      guests_see_each_other: seeEachOther,
      user_ids: [...invited],
    });
    void (async (): Promise<void> => {
      const sent = await settle(sending, 'It could not be saved.');
      setBusy(false);
      setProblem(sent.ok ? null : sent.problem);
      if (sent.ok && initial === undefined) {
        setDraft(draftOf(undefined));
        setInvited(new Set());
      }
    })();
  };

  return (
    <form aria-label={submitLabel} className='grid gap-3' noValidate onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input id={`${id}-title`} value={draft.title} maxLength={LIMITS.title} onChange={field('title')} />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-place`}>Place</Label>
        <Input id={`${id}-place`} value={draft.place} maxLength={LIMITS.place} onChange={field('place')} />
      </div>
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='grid gap-1'>
          <Label htmlFor={`${id}-starts`}>Starts</Label>
          <Input id={`${id}-starts`} type='datetime-local' value={draft.starts} onChange={field('starts')} />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={`${id}-ends`}>Ends</Label>
          <Input id={`${id}-ends`} type='datetime-local' value={draft.ends} onChange={field('ends')} />
        </div>
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-capacity`}>Places (blank for no limit)</Label>
        <Input
          id={`${id}-capacity`}
          type='number'
          inputMode='numeric'
          min={1}
          value={draft.capacity}
          onChange={field('capacity')}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-details`}>Details</Label>
        <Textarea id={`${id}-details`} value={draft.details} maxLength={LIMITS.details} onChange={field('details')} />
      </div>
      <label className='flex items-center gap-2 text-sm'>
        <input type='checkbox' checked={seeEachOther} onChange={(event) => setSeeEachOther(event.target.checked)} />
        Guests see who else is invited
      </label>
      <p className='text-sm text-muted-foreground'>
        Turning this on later also shows the answers already given. Even when it is off, the counts can tell who is coming to
        a small gathering.
      </p>
      {people !== undefined && (
        <fieldset className='grid gap-1'>
          <legend className='text-sm font-medium'>Invite</legend>
          {people.length === 0 && <p className='text-sm text-muted-foreground'>There is no one to invite yet.</p>}
          {people.map((person) => (
            <label key={person.id} className='flex items-center gap-2 text-sm'>
              <input
                type='checkbox'
                checked={invited.has(person.id)}
                onChange={(event) => {
                  const next = new Set(invited);
                  if (event.target.checked) {
                    next.add(person.id);
                  } else {
                    next.delete(person.id);
                  }
                  setInvited(next);
                }}
              />
              {person.name}
            </label>
          ))}
        </fieldset>
      )}
      <ProblemText>{problem}</ProblemText>
      <div>
        <Button type='submit' disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
