// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderTuning } from './testing.mocks';
import { DONE_JOB_ID, jobOf, RUNNING_JOB_ID, TUNED_MODEL, tuningFixture } from './tuning.mocks';
import { TuningJobPage } from './TuningJobPage';

const CANCEL = { name: 'Cancel the job' };
const REFRESH = { name: 'Read again from the provider' };

describe('TuningJobPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a finished job’s tuned model and checkpoints, with no cancel', async () => {
    const view = renderTuning(<TuningJobPage params={{ jobId: DONE_JOB_ID }} />);
    expect(await view.findByText(TUNED_MODEL)).toBeInTheDocument();
    const checkpoints = await view.findByRole('list', { name: 'Checkpoints' });
    expect(within(checkpoints).getAllByRole('listitem')).toHaveLength(2);
    expect(within(checkpoints).getByText(`${TUNED_MODEL}:ckpt-step-200`)).toBeInTheDocument();
    expect(view.queryByRole('button', CANCEL)).toBeNull();
  });

  it('cancels a running job, guarded by the job as loaded, and shows it cancelled', async () => {
    const store = tuningFixture();
    const user = userEvent.setup();
    const view = renderTuning(<TuningJobPage params={{ jobId: RUNNING_JOB_ID }} />, store);
    await user.click(await view.findByRole('button', CANCEL));
    expect(await view.findByText('Cancelled')).toBeInTheDocument();
    expect(jobOf(store, RUNNING_JOB_ID).status).toBe('cancelled');
    expect(view.queryByRole('button', CANCEL)).toBeNull();
  });

  it('shows the job as it is now when it changed since it was loaded', async () => {
    const store = tuningFixture();
    const user = userEvent.setup();
    const view = renderTuning(<TuningJobPage params={{ jobId: RUNNING_JOB_ID }} />, store);
    const cancel = await view.findByRole('button', CANCEL);
    store.jobs = store.jobs.map((row) => (row.id === RUNNING_JOB_ID ? { ...row, updated_at: '2026-11-03T00:00:00' } : row));
    await user.click(cancel);
    expect(await view.findByRole('alert')).toHaveTextContent('The job changed since you loaded it.');
    expect(jobOf(store, RUNNING_JOB_ID).status).toBe('running');
  });

  it('says the provider’s limit plainly on a refresh', async () => {
    const store = tuningFixture();
    const user = userEvent.setup();
    const view = renderTuning(<TuningJobPage params={{ jobId: RUNNING_JOB_ID }} />, store);
    const refresh = await view.findByRole('button', REFRESH);
    store.mood = 'limited';
    await user.click(refresh);
    expect(await view.findByRole('alert')).toHaveTextContent('The provider is limiting this account’s requests.');
  });

  it('says when the job is not there or not the user’s', async () => {
    const view = renderTuning(<TuningJobPage params={{ jobId: 'gone' }} />);
    expect(await view.findByText(/This job does not exist or is not yours\./)).toBeInTheDocument();
  });
});
