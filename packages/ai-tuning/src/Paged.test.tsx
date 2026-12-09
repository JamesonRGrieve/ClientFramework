// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Paged } from './Paged';
import { renderTuning } from './testing.mocks';
import { DONE_JOB_ID, RUNNING_JOB_ID, tuningFixture } from './tuning.mocks';
import { EVENTS_PAGE, jobEvents } from './tuningApi';

function Events({ jobId }: { jobId: string }): React.JSX.Element | null {
  return (
    <Paged
      source={jobEvents(jobId)}
      cursorOf={(event) => event.id}
      render={(event) => event.message}
      label='Events'
      what='the events'
      empty='Nothing yet.'
    />
  );
}

describe('Paged', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the first page, then the next below it on request, until the provider has no more', async () => {
    const user = userEvent.setup();
    const view = renderTuning(<Events jobId={RUNNING_JOB_ID} />);
    const first = await view.findByRole('list', { name: 'Events' });
    expect(within(first).getAllByRole('listitem')).toHaveLength(EVENTS_PAGE);
    await user.click(view.getByRole('button', { name: 'Show more' }));
    await vi.waitFor(() => {
      expect(view.getAllByRole('listitem')).toHaveLength(25);
    });
    expect(view.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says when there is nothing, and offers no more when one page holds it all', async () => {
    const store = tuningFixture();
    store.events[DONE_JOB_ID] = [];
    const view = renderTuning(<Events jobId={DONE_JOB_ID} />, store);
    expect(await view.findByText('Nothing yet.')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says the provider’s failure', async () => {
    const store = tuningFixture();
    store.mood = 'key-refused';
    const view = renderTuning(<Events jobId={RUNNING_JOB_ID} />, store);
    expect(await view.findByText("The provider refused this account's API key")).toBeInTheDocument();
  });
});
