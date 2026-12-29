// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label as FieldLabel } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { useClient, writeProblem } from 'zephyrex';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { labelName, tagConversation, untagConversation, useConversationTags, useLabels } from './tagsApi';

/**
 * A conversation's tags, each with a way to take it off, and a field to add one: a tag the user has
 * made before is reused, a new name makes a new one. Tags are the user's own unless shared.
 */
export function ConversationTags({ conversationId }: { conversationId: string }): ReactElement {
  const client = useClient();
  const { data: labels = [], mutate: refreshLabels } = useLabels();
  const { data: links = [], mutate: refreshLinks } = useConversationTags(conversationId);
  const ids = { field: useId(), known: useId() };
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const nameOf = new Map(labels.map(({ id, name }) => [id, name]));
  const shown = new Set(links.map(({ label_id: id }) => id));

  const settle = async (change: Promise<unknown>, failed: string): Promise<void> => {
    setPending(true);
    setProblem(await writeProblem(change, failed));
    await Promise.all([refreshLabels(), refreshLinks()]);
    setPending(false);
  };

  const add = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (labelName(typed) === '') {
      setProblem('Type a tag.');
      return;
    }
    void settle(
      (async (): Promise<void> => {
        await tagConversation(client, conversationId, typed, labels);
        setTyped('');
      })(),
      'The tag could not be added.',
    );
  };

  return (
    <div className='grid gap-3'>
      {links.length === 0 ? (
        <p className='text-sm text-muted-foreground'>No tags yet.</p>
      ) : (
        <ul aria-label='Tags' className='flex flex-wrap gap-2'>
          {links.map((link) => {
            const name = nameOf.get(link.label_id) ?? 'a tag';
            return (
              <li key={link.id} className='inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm'>
                <span>{name}</span>
                {link.agent_id !== null && link.agent_id !== undefined && (
                  <span className='text-muted-foreground'>(by an agent)</span>
                )}
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  aria-label={`Remove the tag ${name}`}
                  disabled={pending}
                  onClick={() => void settle(untagConversation(client, link), 'The tag could not be removed.')}
                >
                  <span aria-hidden='true'>×</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <form aria-label='Add a tag' className='flex flex-wrap items-end gap-2' onSubmit={add}>
        <div className='grid gap-1'>
          <FieldLabel htmlFor={ids.field}>Tag</FieldLabel>
          <Input id={ids.field} list={ids.known} value={typed} onChange={(event) => setTyped(event.target.value)} />
          <datalist id={ids.known}>
            {labels
              .filter(({ id }) => !shown.has(id))
              .map(({ id, name }) => (
                <option key={id} value={name} />
              ))}
          </datalist>
        </div>
        <Button type='submit' disabled={pending}>
          Add tag
        </Button>
      </form>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}
