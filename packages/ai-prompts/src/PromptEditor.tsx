// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { useRouter } from 'next/navigation.js';
import { type ReactElement, type SyntheticEvent, useId } from 'react';
import { type ConflictField, GuardedConflict, useDraft, useEditBase, useWriteNotice } from 'zephyrex';
import { Textarea } from 'zephyrex/ui/textarea';
import { MAX_PROMPT_CHARACTERS } from './promptModel';
import { type Prompt, usePromptActions } from './promptsApi';
import { PROMPTS_PATH } from './routes';

const CONTENT_ROWS = 10;
const SAVE_FAILURE = 'The prompt could not be saved.';
const REMOVE_FAILURE = 'The prompt could not be deleted.';

const CONFLICT_FIELDS: readonly ConflictField<Prompt>[] = [
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
  { key: 'favourite', label: 'Favourite', format: ({ favourite }) => (favourite === true ? 'Yes' : 'No') },
  { key: 'content', label: 'Prompt' },
];

interface PromptDraft {
  name: string;
  description: string;
  favourite: boolean;
  content: string;
}

const draftOf = ({ name, description, favourite, content }: Prompt): PromptDraft => ({
  name: name ?? '',
  description: description ?? '',
  favourite,
  content,
});

/** Only what the user changed, so a save never rewrites what someone else changed. */
export function promptChanges(prompt: Prompt, draft: PromptDraft): Partial<Prompt> {
  const changes: Partial<Prompt> = {};
  if (draft.name.trim() !== (prompt.name ?? '')) {
    changes.name = draft.name.trim();
  }
  const description = draft.description.trim() === '' ? null : draft.description.trim();
  if (description !== (prompt.description ?? null)) {
    changes.description = description;
  }
  if (draft.favourite !== prompt.favourite) {
    changes.favourite = draft.favourite;
  }
  if (draft.content !== prompt.content) {
    changes.content = draft.content;
  }
  return changes;
}

/** Change a prompt, saved over it as it was loaded; or delete it. */
export function PromptEditor({ prompt }: { prompt: Prompt }): ReactElement {
  const router = useRouter();
  const ids = { name: useId(), description: useId(), favourite: useId(), content: useId() };
  const { update, remove } = usePromptActions(prompt.id);
  const { base, rebaseOnSave } = useEditBase(prompt);
  const [draft, setDraft] = useDraft(base, draftOf);
  const { notice, say, clear, settle } = useWriteNotice();
  const edit = <K extends keyof PromptDraft>(field: K, value: PromptDraft[K]): void => {
    setDraft((current) => ({ ...current, [field]: value }));
    clear();
  };

  const settleSave = (saving: Promise<boolean>): Promise<void> => settle(rebaseOnSave(saving), 'Saved.', SAVE_FAILURE);
  const settleRemove = (removing: Promise<boolean>): Promise<void> =>
    settle(removing, () => router.push(PROMPTS_PATH), REMOVE_FAILURE);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (draft.name.trim() === '' || draft.content.trim() === '') {
      say('A prompt needs a name and some text.');
      return;
    }
    const changes = promptChanges(base, draft);
    if (Object.keys(changes).length === 0) {
      say('Nothing to save.', 'status');
      return;
    }
    void settleSave(update.save(base, changes));
  };

  // The conflict panels sit beside the form, not in it: their choices are not the form's fields.
  return (
    <div className='grid gap-3'>
      <form aria-label='Prompt details' className='grid gap-3' noValidate onSubmit={submit}>
        <div className='grid gap-1'>
          <Label htmlFor={ids.name}>Name</Label>
          <Input id={ids.name} value={draft.name} onChange={(event) => edit('name', event.target.value)} />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={ids.description}>Description</Label>
          <Input
            id={ids.description}
            value={draft.description}
            onChange={(event) => edit('description', event.target.value)}
          />
        </div>
        <div className='flex items-center gap-2'>
          <input
            id={ids.favourite}
            type='checkbox'
            checked={draft.favourite}
            onChange={(event) => edit('favourite', event.target.checked)}
          />
          <Label htmlFor={ids.favourite}>Favourite</Label>
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={ids.content}>Prompt</Label>
          <Textarea
            id={ids.content}
            rows={CONTENT_ROWS}
            maxLength={MAX_PROMPT_CHARACTERS}
            value={draft.content}
            onChange={(event) => edit('content', event.target.value)}
          />
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button type='submit'>Save prompt</Button>
          <Button
            type='button'
            variant='outline'
            className='ml-auto'
            onClick={() => {
              clear();
              void settleRemove(remove.save(prompt, {}));
            }}
          >
            Delete prompt
          </Button>
        </div>
      </form>
      <GuardedConflict
        action={update}
        fields={CONFLICT_FIELDS}
        onResolve={(writing) => {
          void settleSave(writing);
        }}
      />
      <GuardedConflict
        action={remove}
        applyLabel='Delete anyway'
        onResolve={(writing) => {
          void settleRemove(writing);
        }}
      />
      <ProblemText {...notice} />
    </div>
  );
}
