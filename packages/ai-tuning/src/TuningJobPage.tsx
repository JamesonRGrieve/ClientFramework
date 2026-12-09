// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import Link from 'next/link.js';
import { type ReactElement, useState } from 'react';
import { shownTime, StaleWriteError, useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { PageHeader } from 'zephyrex/ui/page-header';
import { Paged } from './Paged';
import { TUNING_PATH } from './routes';
import {
  cancelTuningJob,
  jobCheckpoints,
  jobEvents,
  refreshTuningJob,
  type TuningJob,
  tuningProblem,
  useTuningJob,
} from './tuningApi';
import { isFinished, statusWords } from './tuningModel';

const NOT_YOURS = 'You can see this job but not change it.';
const CHANGED = 'The job changed since you loaded it. It is shown as it is now: try again if you still want to.';

/** One row of the job's facts: shown only when the provider has said it. */
function Fact({ term, value }: { term: string; value: string | null | undefined }): ReactElement | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return (
    <div className='grid gap-0.5 sm:grid-cols-[10rem_1fr]'>
      <dt className='text-muted-foreground'>{term}</dt>
      <dd className='break-all'>{value}</dd>
    </div>
  );
}

/** The job as last read, with a refresh from its provider and, while it runs, a cancel. */
function JobFacts({ job, onChanged }: { job: TuningJob; onChanged: () => Promise<unknown> }): ReactElement {
  const client = useClient();
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const act = (action: (seen: TuningJob) => Promise<TuningJob>): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        await action(job);
      } catch (error) {
        setProblem(error instanceof StaleWriteError ? CHANGED : tuningProblem(error, NOT_YOURS));
      } finally {
        await onChanged();
        setPending(false);
      }
    })();
  };

  return (
    <div className='grid gap-4'>
      <dl className='grid gap-2 text-sm'>
        <Fact term='Status' value={statusWords(job.status)} />
        <Fact term='Model tuned' value={job.base_model} />
        <Fact term='Tuned model' value={job.fine_tuned_model} />
        <Fact term='Why it failed' value={job.error} />
        <Fact term='Suffix' value={job.suffix} />
        <Fact term='Tokens trained' value={job.trained_tokens?.toLocaleString()} />
        <Fact term='Finished' value={shownTime(job.finished_at)} />
        <Fact term='Last read' value={shownTime(job.refreshed_at)} />
      </dl>
      <div className='flex flex-wrap gap-2'>
        <Button
          type='button'
          variant='outline'
          disabled={pending}
          onClick={() => {
            act(async (seen) => refreshTuningJob(client, seen));
          }}
        >
          Read again from the provider
        </Button>
        {!isFinished(job.status) && (
          <Button
            type='button'
            variant='outline'
            className='ml-auto'
            disabled={pending}
            onClick={() => {
              act(async (seen) => cancelTuningJob(client, seen));
            }}
          >
            Cancel the job
          </Button>
        )}
      </div>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** One fine-tuning job: what it is, how it went (the provider's events) and the checkpoints it saved. */
export function TuningJobPage({ params }: { params: Record<string, string> }): ReactElement {
  const jobId = params['jobId'] ?? '';
  const { data: job, error, isLoading, mutate } = useTuningJob(jobId);

  if (error !== undefined) {
    return <LoadProblem className='m-4' what='the job' error={error} onRetry={mutate} />;
  }
  if (job === undefined || job === null) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {isLoading ? 'Loading…' : 'This job does not exist or is not yours.'}{' '}
        <Link href={TUNING_PATH} className='underline'>
          Back to fine-tuning
        </Link>
      </p>
    );
  }

  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      <PageHeader title={job.suffix ?? job.base_model} back={{ href: TUNING_PATH, label: 'Fine-tuning' }} />
      <Card>
        <CardHeader>
          <CardTitle>The job</CardTitle>
        </CardHeader>
        <CardContent>
          <JobFacts job={job} onChanged={mutate} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Events</CardTitle>
          <CardDescription>What the provider reported, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          <Paged
            source={jobEvents(job.id)}
            cursorOf={(event) => event.id}
            render={(event) => (
              <span>
                {event.message ?? event.type}
                {event.created_at === null || event.created_at === undefined ? null : (
                  <span className='text-muted-foreground'> · {shownTime(event.created_at)}</span>
                )}
              </span>
            )}
            label='Events'
            what='the job’s events'
            empty='The provider has reported nothing yet.'
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Checkpoints</CardTitle>
          <CardDescription>Each checkpoint’s model can be used as a model, as the tuned model can.</CardDescription>
        </CardHeader>
        <CardContent>
          <Paged
            source={jobCheckpoints(job.id)}
            cursorOf={(checkpoint) => checkpoint.id}
            render={(checkpoint) => (
              <span className='grid gap-0.5'>
                <span className='break-all font-medium'>{checkpoint.model}</span>
                {checkpoint.step === null || checkpoint.step === undefined ? null : (
                  <span className='text-muted-foreground'>Step {checkpoint.step.toLocaleString()}</span>
                )}
              </span>
            )}
            label='Checkpoints'
            what='the job’s checkpoints'
            empty='No checkpoints yet.'
          />
        </CardContent>
      </Card>
    </main>
  );
}
