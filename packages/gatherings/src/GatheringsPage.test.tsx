// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { fireEvent, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyGatheringsStore, gatheringsFixture, PEOPLE } from './gatherings.mocks';
import { GatheringsPage } from './GatheringsPage';
import { renderGatherings } from './testing.mocks';

const LIST = { name: 'Your gatherings' };
const BOARD_GAMES = 'Board games';

describe('GatheringsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists those to come with where the user stands, and the past ones apart', async () => {
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringsPage people={PEOPLE} />);
    const list = await view.findByRole('list', LIST);
    expect(
      within(list)
        .getAllByRole('button')
        .map((row) => row.textContent),
    ).toEqual([
      expect.stringMatching(/^Picnic in the park.*You host$/),
      expect.stringMatching(/^Dinner at Ada’s.*Not answered$/),
    ]);
    await user.click(view.getByRole('radio', { name: 'Past' }));
    expect(view.getByRole('radio', { name: 'Past' })).toBeChecked();
    expect(await view.findByText('New Year party')).toBeInTheDocument();
    expect(view.queryByText('Picnic in the park')).not.toBeInTheDocument();
  });

  it('makes a gathering with the people chosen, then opens it', async () => {
    const store = emptyGatheringsStore();
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringsPage people={PEOPLE} />, store);
    expect(await view.findByText('Nothing to come yet.')).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'New gathering' }));
    const form = view.getByRole('form', { name: 'Make the gathering' });
    await user.type(within(form).getByLabelText('Title'), BOARD_GAMES);
    fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '2027-03-01T19:00' } });
    fireEvent.change(within(form).getByLabelText('Ends'), { target: { value: '2027-03-01T22:00' } });
    await user.type(within(form).getByLabelText('Places (blank for no limit)'), '4');
    await user.click(within(form).getByLabelText('Bo'));
    await user.click(within(form).getByRole('button', { name: 'Make the gathering' }));
    expect(await view.findByRole('heading', { name: BOARD_GAMES, level: 2 })).toBeInTheDocument();
    expect(store.gatherings).toHaveLength(1);
    expect(store.gatherings[0]).toMatchObject({ capacity: 4, guests: [expect.objectContaining({ user_id: 'u-bo' })] });
    expect(await view.findByRole('list', LIST)).toHaveTextContent(BOARD_GAMES);
  });

  it('opens a gathering from the list', async () => {
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringsPage people={PEOPLE} />, gatheringsFixture());
    await user.click(await view.findByRole('button', { name: /Dinner at Ada’s/ }));
    expect(await view.findByRole('heading', { name: 'Dinner at Ada’s', level: 2 })).toBeInTheDocument();
    expect(view.getByText('Hosted by Ada.')).toBeInTheDocument();
  });
});
