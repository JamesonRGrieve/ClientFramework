// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { useRouter } from 'next/navigation.js';
import { type ReactElement, type SyntheticEvent, useId } from 'react';
import { type ConflictField, GuardedConflict, useDraft, useEditBase, useWriteNotice } from 'zephyrex';
import { type Conversation, useConversationActions } from './conversationsApi';
import { CONVERSATIONS_PATH } from './routes';

const SAVE_FAILURE = 'The chat could not be saved.';
const REMOVE_FAILURE = 'The conversation could not be deleted.';

const CONFLICT_FIELDS: readonly ConflictField<Conversation>[] = [
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
];

interface DetailsDraft {
  name: string;
  description: string;
}

const draftOf = ({ name, description }: Conversation): DetailsDraft => ({
  name: name ?? '',
  description: description ?? '',
});

/** Only what the user changed, so a save never rewrites what someone else changed. */
export function detailsChanges(conversation: Conversation, draft: DetailsDraft): Partial<Conversation> {
  const changes: Partial<Conversation> = {};
  if (draft.name.trim() !== (conversation.name ?? '')) {
    changes.name = draft.name.trim();
  }
  const description = draft.description.trim() === '' ? null : draft.description.trim();
  if (description !== (conversation.description ?? null)) {
    changes.description = description;
  }
  return changes;
}

/**
 * A group chat's name and description, which anyone in it may change, saved over the chat as it was
 * loaded; and, for its owner, deleting the conversation.
 */
export function ConversationDetails({
  conversation,
  viewerOwns,
}: {
  conversation: Conversation;
  viewerOwns: boolean;
}): ReactElement {
  const router = useRouter();
  const ids = { name: useId(), description: useId() };
  const { update, remove } = useConversationActions(conversation.id);
  const { base, rebaseOnSave } = useEditBase(conversation);
  const [draft, setDraft] = useDraft(base, draftOf);
  const { notice, say, clear, settle } = useWriteNotice();
  const edit = (field: keyof DetailsDraft, value: string): void => {
    setDraft((current) => ({ ...current, [field]: value }));
    clear();
  };

  const settleSave = (saving: Promise<boolean>): Promise<void> => settle(rebaseOnSave(saving), 'Saved.', SAVE_FAILURE);

  const settleRemove = (removing: Promise<boolean>): Promise<void> =>
    settle(removing, () => router.push(CONVERSATIONS_PATH), REMOVE_FAILURE);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (draft.name.trim() === '') {
      say('Give the chat a name.');
      return;
    }
    const changes = detailsChanges(base, draft);
    if (Object.keys(changes).length === 0) {
      say('Nothing to save.', 'status');
      return;
    }
    void settleSave(update.save(base, changes));
  };

  return (
    <div className='grid gap-3'>
      {conversation.is_group_chat && (
        <form aria-label='Chat details' className='grid gap-3' onSubmit={submit}>
          <div className='grid gap-1'>
            <Label htmlFor={ids.name}>Name</Label>
            <Input id={ids.name} value={draft.name} required onChange={(event) => edit('name', event.target.value)} />
          </div>
          <div className='grid gap-1'>
            <Label htmlFor={ids.description}>Description</Label>
            <Input
              id={ids.description}
              value={draft.description}
              onChange={(event) => edit('description', event.target.value)}
            />
          </div>
          <div>
            <Button type='submit'>Save details</Button>
          </div>
        </form>
      )}
      {viewerOwns && (
        <div>
          <Button
            type='button'
            variant='outline'
            onClick={() => {
              clear();
              void settleRemove(remove.save(conversation, {}));
            }}
          >
            Delete conversation
          </Button>
        </div>
      )}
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
