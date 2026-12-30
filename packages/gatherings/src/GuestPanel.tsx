// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { useClient } from 'zephyrex';
import { chipGroup } from 'zephyrex/hooks/chipKeys';
import { Button } from 'zephyrex/ui/button';
import { ChoiceChip } from 'zephyrex/ui/choice-chip';
import { Input } from 'zephyrex/ui/input';
import { Label } from 'zephyrex/ui/label';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Textarea } from 'zephyrex/ui/textarea';
import { gatheringsApi, settle } from './gatheringsApi';
import {
  ANSWERS,
  type Answer,
  answerLabel,
  fromLocalInput,
  type Gathering,
  type GuestEntry,
  LIMITS,
  standing,
  whenLabel,
} from './gatheringsModel';

interface GuestPanelProps {
  gathering: Gathering;
  /** The user's own entry on it. */
  you: GuestEntry;
  /** Whether it is over or called off: then nothing can be answered or proposed. */
  ended: boolean;
  /** Shows the gathering as the server now answers it (or reads it again when a write failed). */
  onChanged: (gathering?: Gathering) => void;
}

const PROPOSAL_STATUS = { pending: 'Waiting for the host', accepted: 'Accepted', declined: 'Declined' } as const;

/** Yes, maybe or no, with a note for the host. */
function AnswerForm({ gathering, you, onChanged }: Omit<GuestPanelProps, 'ended'>): ReactElement {
  const client = useClient();
  const id = useId();
  const [chosen, setChosen] = useState<Answer | undefined>(you.answer === 'invited' ? undefined : you.answer);
  const [note, setNote] = useState(you.note ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (chosen === undefined) {
      setProblem('Choose going, maybe or can’t go.');
      return;
    }
    const answering = gatheringsApi.answer(client, gathering, chosen, note.trim() === '' ? null : note.trim());
    void (async (): Promise<void> => {
      const answered = await settle(answering, 'Your answer could not be sent.');
      setProblem(answered.ok ? null : answered.problem);
      onChanged(answered.ok ? answered.value : undefined);
    })();
  };

  return (
    <form aria-label='Your answer' className='grid gap-2' noValidate onSubmit={submit}>
      <span id={`${id}-answer`} className='text-sm font-medium'>
        Are you going?
      </span>
      <div role='radiogroup' aria-labelledby={`${id}-answer`} ref={chipGroup} className='flex flex-wrap gap-2'>
        {ANSWERS.map((answer) => (
          <ChoiceChip
            key={answer}
            checked={chosen === answer}
            onClick={() => {
              setChosen((current) => (current === answer ? undefined : answer));
              setProblem(null);
            }}
          >
            {answerLabel(answer)}
          </ChoiceChip>
        ))}
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-note`}>A note for the host</Label>
        <Textarea id={`${id}-note`} value={note} maxLength={LIMITS.note} onChange={(event) => setNote(event.target.value)} />
      </div>
      <ProblemText>{problem}</ProblemText>
      <div>
        <Button type='submit'>Send answer</Button>
      </div>
    </form>
  );
}

/** Another time the guest would rather, for the host to accept or decline. */
function ProposeForm({ gathering, onChanged }: Pick<GuestPanelProps, 'gathering' | 'onChanged'>): ReactElement {
  const client = useClient();
  const id = useId();
  const [starts, setStarts] = useState('');
  const [ends, setEnds] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const pending = gathering.proposals.filter(({ status }) => status === 'pending').length;

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (starts === '' || ends === '' || new Date(ends).getTime() <= new Date(starts).getTime()) {
      setProblem('Give a start, and an end after it.');
      return;
    }
    const proposing = gatheringsApi.propose(client, gathering, {
      starts_at: fromLocalInput(starts),
      ends_at: fromLocalInput(ends),
      note: note.trim() === '' ? null : note.trim(),
    });
    void (async (): Promise<void> => {
      const proposed = await settle(proposing, 'The time could not be proposed.');
      setProblem(proposed.ok ? null : proposed.problem);
      if (proposed.ok) {
        setStarts('');
        setEnds('');
        setNote('');
      }
      onChanged(proposed.ok ? proposed.value : undefined);
    })();
  };

  if (pending >= LIMITS.pendingProposals) {
    return (
      <p className='text-sm text-muted-foreground'>
        You have {String(LIMITS.pendingProposals)} times waiting for the host: wait for an answer before proposing another.
      </p>
    );
  }
  return (
    <form aria-label='Propose another time' className='grid gap-2' noValidate onSubmit={submit}>
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='grid gap-1'>
          <Label htmlFor={`${id}-starts`}>Could start</Label>
          <Input
            id={`${id}-starts`}
            type='datetime-local'
            value={starts}
            onChange={(event) => setStarts(event.target.value)}
          />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={`${id}-ends`}>Could end</Label>
          <Input id={`${id}-ends`} type='datetime-local' value={ends} onChange={(event) => setEnds(event.target.value)} />
        </div>
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-why`}>Why this time</Label>
        <Input id={`${id}-why`} value={note} maxLength={LIMITS.note} onChange={(event) => setNote(event.target.value)} />
      </div>
      <ProblemText>{problem}</ProblemText>
      <div>
        <Button type='submit' variant='outline'>
          Propose this time
        </Button>
      </div>
    </form>
  );
}

/** A guest's side of a gathering: where they stand, their answer, and other times they proposed. */
export function GuestPanel({ gathering, you, ended, onChanged }: GuestPanelProps): ReactElement {
  return (
    <div className='grid gap-4'>
      <p role='status' className='text-sm font-medium'>
        {standing(you)}
      </p>
      {!ended && <AnswerForm key={gathering.updated_at ?? ''} gathering={gathering} you={you} onChanged={onChanged} />}
      {gathering.proposals.length > 0 && (
        <ul aria-label='Times you proposed' className='grid gap-1 text-sm'>
          {gathering.proposals.map((proposal) => (
            <li key={proposal.id}>
              {whenLabel(proposal)}: {PROPOSAL_STATUS[proposal.status]}
            </li>
          ))}
        </ul>
      )}
      {!ended && <ProposeForm gathering={gathering} onChanged={onChanged} />}
    </div>
  );
}
