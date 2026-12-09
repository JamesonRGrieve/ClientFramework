// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountJobs } from './AccountJobs';
import { renderTuning } from './testing.mocks';
import { ACCOUNT_ID, READ_ONLY_ACCOUNT_ID } from './tuning.mocks';

describe('AccountJobs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks nothing until an account is chosen, then lists every job on it, made here or not', async () => {
    const user = userEvent.setup();
    const view = renderTuning(<AccountJobs />);
    expect(view.queryByRole('list', { name: 'Jobs on the account' })).toBeNull();
    await view.findByRole('option', { name: 'Research account' });
    await user.selectOptions(view.getByLabelText('Account'), ACCOUNT_ID);
    const list = await view.findByRole('list', { name: 'Jobs on the account' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'gpt-4o-mini-2024-07-18 · Trainingftjob-job-running',
      'gpt-4o-mini-2024-07-18 · Doneft:gpt-4o-mini-2024-07-18:acme:support:abc123',
      'gpt-4o-2024-08-06 · FailedInvalid file',
    ]);
  });

  it('says so when the account may be seen but not used', async () => {
    const user = userEvent.setup();
    const view = renderTuning(<AccountJobs />);
    await view.findByRole('option', { name: 'Shared account' });
    await user.selectOptions(view.getByLabelText('Account'), READ_ONLY_ACCOUNT_ID);
    expect(await view.findByText('Not authorized to use this account')).toBeInTheDocument();
  });
});
