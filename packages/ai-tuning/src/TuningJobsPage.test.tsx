// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderTuning } from './testing.mocks';
import { emptyTuningStore } from './tuning.mocks';
import { TuningJobsPage } from './TuningJobsPage';

describe('TuningJobsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the jobs, newest first, each linking to its page with its status and tuned model', async () => {
    const view = renderTuning(<TuningJobsPage />);
    const list = await view.findByRole('list', { name: 'Jobs' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'gpt-4o-mini-2024-07-18 · supportTraining',
      'gpt-4o-mini-2024-07-18 · supportDone · ft:gpt-4o-mini-2024-07-18:acme:support:abc123',
    ]);
    expect(within(list).getAllByRole('link')[0]).toHaveAttribute('href', '/tuning/job-running');
    expect(view.getByRole('form', { name: 'Start a job' })).toBeInTheDocument();
  });

  it('says when there are no jobs yet', async () => {
    const view = renderTuning(<TuningJobsPage />, emptyTuningStore());
    expect(await view.findByText('You have started no fine-tuning jobs yet.')).toBeInTheDocument();
  });
});
