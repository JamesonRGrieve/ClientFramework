// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, type ReactNode, useState } from 'react';
import { GuardedConflict, serverInstant, useClient, useDraft, useEditBase, useWriteNotice } from 'zephyrex';
import { SkeletonRows } from 'zephyrex/ui/skeleton';
import { createRecord, useRecordActions, useRecords } from './healthApi';
import { type FieldTones, RecordForm, draftProblem, type Suggestions } from './RecordForm';
import { changesFrom, conflictFields, type HealthRow, type RecordType } from './records';

/** How a record's time shows in the list: short, with the full instant on hover. */
const WHEN: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
};

/** Change one record, saved over the row it was opened on; or delete it. */
function RecordEditor<T extends HealthRow>({
  type,
  row,
  onClose,
  suggestions,
  tones,
}: {
  type: RecordType<T>;
  row: T;
  onClose: () => void;
  suggestions?: Suggestions | undefined;
  tones?: FieldTones | undefined;
}): ReactElement {
  const { update, remove } = useRecordActions(type);
  const { base, rebaseOnSave } = useEditBase(row);
  const [draft, setDraft] = useDraft(base, type.draftOf);
  const { notice, say, clear, settle } = useWriteNotice();
  const failure = `The ${type.title.toLowerCase()} could not be saved.`;

  const settleSave = (saving: Promise<boolean>): Promise<void> => settle(rebaseOnSave(saving), 'Saved.', failure);
  const settleRemove = (removing: Promise<boolean>): Promise<void> =>
    settle(removing, onClose, `The ${type.title.toLowerCase()} could not be deleted.`);

  const submit = (): void => {
    const problem = draftProblem(type, draft);
    if (problem !== null) {
      say(problem);
      return;
    }
    const changes = changesFrom(type, base, draft);
    if (Object.keys(changes).length === 0) {
      say('Nothing to save.', 'status');
      return;
    }
    void settleSave(update.save(base, changes));
  };

  return (
    <section aria-label={`Edit ${type.title.toLowerCase()}`} className='grid gap-3 rounded-md border p-4'>
      <RecordForm
        type={type}
        draft={draft}
        label={`Edit ${type.title.toLowerCase()}`}
        suggestions={suggestions}
        tones={tones}
        onEdit={(key, value) => {
          setDraft((current) => ({ ...current, [key]: value }));
          clear();
        }}
        onSubmit={submit}
      >
        <Button type='submit'>Save</Button>
        <Button type='button' variant='ghost' onClick={onClose}>
          Close
        </Button>
        <Button
          type='button'
          variant='outline'
          className='ml-auto'
          onClick={() => {
            void settleRemove(remove.save(base, {}));
          }}
        >
          Delete
        </Button>
      </RecordForm>
      <GuardedConflict
        action={update}
        fields={conflictFields(type)}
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
    </section>
  );
}

/** Record a new `type` entry, starting from now. */
function NewRecordForm<T extends HealthRow>({
  type,
  suggestions,
  tones,
  stacked = false,
}: {
  type: RecordType<T>;
  suggestions?: Suggestions | undefined;
  tones?: FieldTones | undefined;
  stacked?: boolean;
}): ReactElement {
  const client = useClient();
  const { mutate: refresh } = useRecords(type);
  const [draft, setDraft] = useState(() => type.draftOf(null));
  const { notice, say, clear, settle } = useWriteNotice();

  const submit = (): void => {
    const problem = draftProblem(type, draft);
    if (problem !== null) {
      say(problem);
      return;
    }
    const adding = (async (): Promise<boolean> => {
      await createRecord(client, type, changesFrom(type, null, draft));
      await refresh();
      setDraft(type.draftOf(null));
      return true;
    })();
    void settle(adding, 'Recorded.', `The ${type.title.toLowerCase()} could not be recorded.`);
  };

  return (
    <section aria-label={`New ${type.title.toLowerCase()}`} className='grid gap-3'>
      <RecordForm
        type={type}
        draft={draft}
        label={`New ${type.title.toLowerCase()}`}
        suggestions={suggestions}
        tones={tones}
        stacked={stacked}
        onEdit={(key, value) => {
          setDraft((current) => ({ ...current, [key]: value }));
          clear();
        }}
        onSubmit={submit}
      >
        <Button type='submit'>Record {type.title.toLowerCase()}</Button>
      </RecordForm>
      <ProblemText {...notice} />
    </section>
  );
}

/** A `type` log: its records newest first, one at a time open to edit, and a form to record another. */
export function RecordsPanel<T extends HealthRow>({
  type,
  suggestions,
  tones,
  layout = 'stack',
  lead,
}: {
  type: RecordType<T>;
  /** Per field key, values a text field offers one tap each (e.g. the people in your tree). */
  suggestions?: Suggestions | undefined;
  /** Per field key, a scale's colour per whole value (a mood red through green, as `lead` colours the history). */
  tones?: FieldTones | undefined;
  /** `split`: on a wide screen the form and the history sit side by side, the history headed. */
  layout?: 'stack' | 'split';
  /** Something shown before each record in the history, such as a mood marker. */
  lead?: (row: T) => ReactNode;
}): ReactElement {
  const records = useRecords(type);
  const [openId, setOpenId] = useState<string | null>(null);
  const all = records.data ?? [];
  const open = all.find((row) => row.id === openId);

  return (
    <div className={layout === 'split' ? 'grid items-start gap-6 lg:grid-cols-2 lg:gap-10' : 'grid gap-6'}>
      <NewRecordForm type={type} suggestions={suggestions} tones={tones} stacked={layout === 'split'} />
      <div className='grid content-start gap-4'>
        {layout === 'split' && (
          <h2 className='text-sm font-semibold uppercase tracking-wide text-muted-foreground'>
            History{all.length > 0 && <span className='ml-2 font-normal tabular-nums'>{String(all.length)}</span>}
          </h2>
        )}
        {records.error !== undefined && (
          <LoadProblem
            what={`the ${type.plural.toLowerCase()}`}
            error={records.error}
            onRetry={async () => records.mutate()}
          />
        )}
        {records.error === undefined && all.length === 0 && records.isLoading && (
          <SkeletonRows rows={2} label={`Loading ${type.plural.toLowerCase()}`} />
        )}
        {records.error === undefined && all.length === 0 && !records.isLoading && (
          <p className='text-sm text-muted-foreground'>No {type.plural.toLowerCase()} recorded yet.</p>
        )}
        {all.length > 0 && (
          <ul aria-label={type.plural} className='divide-y rounded-md border'>
            {all.map((row) => (
              <li key={row.id} className='flex items-center gap-3 px-4 py-3 text-sm'>
                {lead?.(row)}
                {/* On a phone the date goes under the description, so a long one isn't squeezed into two lines. */}
                <div className='grid min-w-0 flex-1 gap-0.5 sm:flex sm:items-center sm:justify-between sm:gap-3'>
                  <button
                    type='button'
                    className='text-left font-medium hover:underline'
                    aria-expanded={row.id === openId}
                    onClick={() => setOpenId(row.id === openId ? null : row.id)}
                  >
                    {type.describe(row)}
                  </button>
                  <time
                    dateTime={serverInstant(type.timeOf(row)).toISOString()}
                    title={serverInstant(type.timeOf(row)).toLocaleString()}
                    className='shrink-0 text-xs tabular-nums text-muted-foreground sm:text-sm'
                  >
                    {serverInstant(type.timeOf(row)).toLocaleString(undefined, WHEN)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
        {open !== undefined && (
          <RecordEditor
            key={open.id}
            type={type}
            row={open}
            onClose={() => setOpenId(null)}
            suggestions={suggestions}
            tones={tones}
          />
        )}
      </div>
    </div>
  );
}
