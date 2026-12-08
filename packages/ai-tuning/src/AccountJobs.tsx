// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId, useState } from 'react';
import { Paged } from './Paged';
import { accountJobs, type ProviderJob, useTuningAccounts } from './tuningApi';
import { statusWords } from './tuningModel';

function ProviderJobRow({ job }: { job: ProviderJob }): ReactElement {
  return (
    <span className='grid gap-0.5'>
      <span className='font-medium'>
        {job.base_model} · {statusWords(job.status)}
      </span>
      <span className='break-all text-muted-foreground'>
        {job.fine_tuned_model ?? job.error ?? job.provider_job_id}
      </span>
    </span>
  );
}

/**
 * Every job on a fine-tuning account as its provider lists them, jobs made elsewhere (in the provider's
 * own console, or by another app) included. It takes use access to the account, not just sight of it.
 */
export function AccountJobs(): ReactElement {
  const id = useId();
  const { accounts } = useTuningAccounts();
  const [accountId, setAccountId] = useState('');
  return (
    <div className='grid gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <Label htmlFor={id}>Account</Label>
        <select
          id={id}
          className='h-9 rounded-md border bg-background px-2 text-sm'
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
        >
          <option value=''>Choose an account</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </div>
      {accountId !== '' && (
        <Paged
          key={accountId}
          source={accountJobs(accountId)}
          cursorOf={(job) => job.provider_job_id}
          render={(job) => <ProviderJobRow job={job} />}
          label='Jobs on the account'
          what='the account’s jobs'
          empty='The provider lists no jobs on this account.'
        />
      )}
    </div>
  );
}
