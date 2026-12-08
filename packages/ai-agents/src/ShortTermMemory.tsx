// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { type ConflictField, GuardedConflict, useClient, useDraft, useEditBase, writeProblem } from 'zephyrex';
import { Textarea } from 'zephyrex/ui/textarea';
import {
  addShortTermMemory,
  MAX_MEMORY_KEY_CHARACTERS,
  MAX_SHORT_TERM_MEMORIES,
  memoryFull,
  type ShortTermMemory as Entry,
  useShortTermMemories,
  useShortTermMemoryActions,
} from './agentsApi';

const CONTENT_ROWS = 2;
const SAVE_FAILURE = 'The memory could not be saved.';

const CONFLICT_FIELDS: readonly ConflictField<Entry>[] = [{ key: 'content', label: 'Content' }];

const contentOf = ({ content }: Entry): string => content;

/** One working memory: its content, saved over it as loaded; or forgetting it. */
function EntryRow({ entry }: { entry: Entry }): ReactElement {
  const id = useId();
  const { update, remove } = useShortTermMemoryActions(entry.agent_id);
  const { base, rebaseOnSave } = useEditBase(entry);
  const [content, setContent] = useDraft(base, contentOf);
  const [problem, setProblem] = useState<string | null>(null);

  const settle = async (writing: Promise<boolean>): Promise<void> => {
    setProblem(await writeProblem(rebaseOnSave(writing), SAVE_FAILURE));
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (content === base.content) {
      return;
    }
    setProblem(null);
    void settle(update.save(base, { content }));
  };

  return (
    <li className='grid gap-2 px-4 py-3 text-sm'>
      <form aria-label={`Memory ${entry.key}`} className='grid gap-2' noValidate onSubmit={submit}>
        <Label htmlFor={id}>
          <code>{entry.key}</code>
        </Label>
        <Textarea id={id} rows={CONTENT_ROWS} value={content} onChange={(event) => setContent(event.target.value)} />
        <div className='flex gap-2'>
          <Button type='submit' size='sm'>
            Save
          </Button>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            onClick={() => {
              setProblem(null);
              void settle(remove.save(entry, {}));
            }}
          >
            Forget
          </Button>
        </div>
      </form>
      <GuardedConflict
        action={update}
        fields={CONFLICT_FIELDS}
        onResolve={(writing) => {
          void settle(writing);
        }}
      />
      <GuardedConflict
        action={remove}
        applyLabel='Forget anyway'
        onResolve={(writing) => {
          void settle(writing);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** Add a working memory under a key; a key the agent already has is changed rather than doubled. */
function NewEntryForm({ agentId }: { agentId: string }): ReactElement {
  const client = useClient();
  const ids = { key: useId(), content: useId() };
  const { data: entries = [] } = useShortTermMemories(agentId);
  const [key, setKey] = useState('');
  const [content, setContent] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // Said before the server would refuse; the server's own 422 still says so when its limit differs.
  const full = entries.length >= MAX_SHORT_TERM_MEMORIES;

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (key.trim() === '' || content.trim() === '') {
      setProblem('Give the memory a key and some content.');
      return;
    }
    if (entries.some((entry) => entry.key === key.trim())) {
      setProblem(`The agent already remembers ${key.trim()}: change it above.`);
      return;
    }
    const adding = (async (): Promise<void> => {
      await addShortTermMemory(client, agentId, key.trim(), content.trim());
      setKey('');
      setContent('');
    })();
    void writeProblem(adding, 'The memory could not be added.').then(setProblem);
  };

  return (
    <form aria-label='New working memory' className='grid gap-2' noValidate onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.key}>Key</Label>
        <Input
          id={ids.key}
          value={key}
          maxLength={MAX_MEMORY_KEY_CHARACTERS}
          onChange={(event) => setKey(event.target.value)}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.content}>Content</Label>
        <Textarea
          id={ids.content}
          rows={CONTENT_ROWS}
          value={content}
          onChange={(event) => setContent(event.target.value)}
        />
      </div>
      <div>
        <Button type='submit' disabled={full}>
          Add
        </Button>
      </div>
      {full && <p className='text-sm text-muted-foreground'>{memoryFull(MAX_SHORT_TERM_MEMORIES)}</p>}
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/** The agent's working memory: what goes into every one of its turns. */
export function ShortTermMemory({ agentId }: { agentId: string }): ReactElement {
  const { data: entries = [], error, isLoading, mutate } = useShortTermMemories(agentId);
  return (
    <div className='grid gap-4'>
      {error !== undefined && <LoadProblem what='the working memory' error={error} onRetry={mutate} />}
      {error === undefined && entries.length === 0 && (
        <ListStatus loading={isLoading}>Nothing in working memory.</ListStatus>
      )}
      {entries.length > 0 && (
        <ul aria-label='Working memory' className='divide-y rounded-md border'>
          {entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
      <NewEntryForm agentId={agentId} />
    </div>
  );
}
