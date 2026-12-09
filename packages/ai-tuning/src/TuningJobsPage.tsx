// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import Link from 'next/link.js';
import type { ReactElement } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { AccountJobs } from './AccountJobs';
import { tuningJobPagePath } from './routes';
import { SubmitJobForm } from './SubmitJobForm';
import { useTuningJobs } from './tuningApi';
import { statusWords } from './tuningModel';

/** The user's fine-tuning jobs, each opening its page; a form to start one; and every job on an account. */
export function TuningJobsPage(): ReactElement {
  const { data: jobs = [], error, isLoading, mutate } = useTuningJobs();

  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      <Card>
        <CardHeader>
          <CardTitle>Fine-tuning</CardTitle>
          <CardDescription>
            Your jobs as last read from their provider. A finished job names its tuned model: use it as an AI instance’s
            model.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error !== undefined && <LoadProblem what='your jobs' error={error} onRetry={mutate} />}
          {error === undefined && jobs.length === 0 && (
            <ListStatus loading={isLoading}>You have started no fine-tuning jobs yet.</ListStatus>
          )}
          {jobs.length > 0 && (
            <ul aria-label='Jobs' className='divide-y rounded-md border'>
              {jobs.map((job) => (
                <li key={job.id} className='grid gap-1 px-4 py-3 text-sm'>
                  <Link href={tuningJobPagePath(job.id)} className='font-medium hover:underline'>
                    {job.base_model}
                    {job.suffix === null || job.suffix === undefined ? '' : ` · ${job.suffix}`}
                  </Link>
                  <span className='break-all text-muted-foreground'>
                    {statusWords(job.status)}
                    {job.fine_tuned_model === null || job.fine_tuned_model === undefined ? '' : ` · ${job.fine_tuned_model}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Start a job</CardTitle>
          <CardDescription>
            A chat-format JSONL file, one example a line (at most 10 MiB). The provider checks it before training.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SubmitJobForm />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Jobs on an account</CardTitle>
          <CardDescription>Everything the provider lists on the account, including jobs started elsewhere.</CardDescription>
        </CardHeader>
        <CardContent>
          <AccountJobs />
        </CardContent>
      </Card>
    </main>
  );
}
