// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudFixture } from './cloud.mocks';
import { CloudFiles } from './CloudFiles';
import { renderCloud } from './testing.mocks';

describe('CloudFiles', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the file the user opens from their Drive, as text', async () => {
    const view = renderCloud(<CloudFiles />);
    const user = userEvent.setup();
    await user.click(await view.findByRole('button', { name: 'Campaign notes folder' }));
    await user.click(await view.findByRole('button', { name: 'Session 12 recap' }));
    const opened = await view.findByRole('region', { name: 'Session 12 recap' });
    expect(within(opened).getByText(/The party reached the harbour at dusk\./)).toBeInTheDocument();
    expect(within(opened).getByText(/^# Session 12/)).toBeInTheDocument();
  });

  it('opens nothing until a file is chosen, and passes a refusal through', async () => {
    const view = renderCloud(<CloudFiles />, { ...cloudFixture(), link: 'never' });
    expect(await view.findByRole('link', { name: 'Connect Google Drive' })).toBeInTheDocument();
    expect(view.queryByRole('region')).not.toBeInTheDocument();
  });
});
