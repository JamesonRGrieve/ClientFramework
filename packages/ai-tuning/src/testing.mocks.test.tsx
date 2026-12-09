// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderTuning } from './testing.mocks';
import { emptyTuningStore } from './tuning.mocks';
import { useTuningJobs } from './tuningApi';

function JobCount(): string {
  return `${String(useTuningJobs().data?.length ?? 0)} jobs`;
}

describe('renderTuning', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the fine-tuning routes from the given store', async () => {
    const view = renderTuning(<JobCount />);
    expect(await view.findByText('2 jobs')).toBeInTheDocument();
  });

  it('serves no jobs from an empty store', async () => {
    const view = renderTuning(<JobCount />, emptyTuningStore());
    expect(await view.findByText('0 jobs')).toBeInTheDocument();
  });
});
