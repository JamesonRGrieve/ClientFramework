// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { useRouter } from 'next/navigation.js';
import { type ChangeEvent, type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { useClient } from 'zephyrex';
import { tuningJobPagePath } from './routes';
import { type NewTuningJob, submitTuningJob, tuningProblem, useTuningAccounts } from './tuningApi';
import { draftProblem, EMPTY_DRAFT, type JobDraft } from './tuningModel';

const NOT_YOURS = 'You can see this account but not run jobs on it. Ask its owner for use access.';

/** What the server is sent for `draft`: blank optional settings are left to the provider. */
function bodyOf(draft: JobDraft): NewTuningJob {
  const suffix = draft.suffix.trim();
  return {
    provider_instance_id: draft.accountId,
    base_model: draft.baseModel.trim(),
    training_data: draft.training,
    ...(draft.validation === '' ? {} : { validation_data: draft.validation }),
    ...(suffix === '' ? {} : { suffix }),
    ...(draft.epochs === '' ? {} : { n_epochs: Number(draft.epochs.trim()) }),
  };
}

/** A file input that reads the chosen file as text (empty again when it is cleared). */
function DatasetInput({
  label,
  name,
  onRead,
}: {
  label: string;
  name: string;
  onRead: (text: string) => void;
}): ReactElement {
  const id = useId();
  const read = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (file === undefined) {
      onRead('');
      return;
    }
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      onRead(typeof reader.result === 'string' ? reader.result : '');
    });
    reader.readAsText(file);
  };
  return (
    <div className='grid gap-1'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type='file'
        accept='.jsonl,application/jsonl,application/x-ndjson,text/plain'
        onChange={read}
      />
    </div>
  );
}

/**
 * Starts a fine-tuning job: the account to train on, the model, a chat-format JSONL training file (and
 * a validation file if wanted), and the optional settings. The provider checks the files and trains;
 * the new job's page shows how it goes.
 */
export function SubmitJobForm(): ReactElement {
  const client = useClient();
  const router = useRouter();
  const { accounts, isLoading } = useTuningAccounts();
  const ids = { account: useId(), model: useId(), suffix: useId(), epochs: useId() };
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: Partial<JobDraft>): void => {
    // A file is read after the change that chose it: merge into the draft as it is then.
    setDraft((current) => ({ ...current, ...next }));
    setProblem(null);
  };

  if (!isLoading && accounts.length === 0) {
    return (
      <p className='text-sm text-muted-foreground'>
        You have no fine-tuning account. Add an OpenAI fine-tuning provider instance with its API key first.
      </p>
    );
  }

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const wrong = draftProblem(draft);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    setPending(true);
    void (async (): Promise<void> => {
      try {
        const made = await submitTuningJob(client, bodyOf(draft));
        router.push(tuningJobPagePath(made.id));
      } catch (error) {
        setProblem(tuningProblem(error, NOT_YOURS));
      } finally {
        setPending(false);
      }
    })();
  };

  return (
    // noValidate: the form's own checks say what's wrong, in the server's terms.
    <form aria-label='Start a job' className='grid gap-3' noValidate onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.account}>Account</Label>
        <select
          id={ids.account}
          className='h-9 rounded-md border bg-background px-2 text-sm'
          value={draft.accountId}
          onChange={(event) => change({ accountId: event.target.value })}
        >
          <option value=''>Choose an account</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.model}>Model to tune</Label>
        <Input
          id={ids.model}
          value={draft.baseModel}
          placeholder='gpt-4o-mini-2024-07-18'
          onChange={(event) => change({ baseModel: event.target.value })}
        />
      </div>
      <DatasetInput label='Training file' name='training' onRead={(training) => change({ training })} />
      <DatasetInput label='Validation file (optional)' name='validation' onRead={(validation) => change({ validation })} />
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='grid gap-1'>
          <Label htmlFor={ids.suffix}>Suffix (optional)</Label>
          <Input id={ids.suffix} value={draft.suffix} onChange={(event) => change({ suffix: event.target.value })} />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={ids.epochs}>Epochs (optional)</Label>
          <Input
            id={ids.epochs}
            inputMode='numeric'
            value={draft.epochs}
            onChange={(event) => change({ epochs: event.target.value })}
          />
        </div>
      </div>
      <div>
        <Button type='submit' disabled={pending}>
          {pending ? 'Uploading…' : 'Start the job'}
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}
