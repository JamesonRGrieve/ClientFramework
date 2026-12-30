// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, PEOPLE } from './gatherings.mocks';
import { GatheringForm } from './GatheringForm';
import { renderGatherings } from './testing.mocks';

const SAVE = 'Save it';
const SAVE_BUTTON = { name: SAVE };

describe('GatheringForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for a title, both times in order, and a whole number of places before sending', async () => {
    const onSubmit = vi.fn(async () => Promise.resolve());
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringForm people={PEOPLE} submitLabel={SAVE} onSubmit={onSubmit} />);
    await user.click(view.getByRole('button', SAVE_BUTTON));
    expect(view.getByText('Give it a title.')).toBeInTheDocument();
    await user.type(view.getByLabelText('Title'), ' Quiz night ');
    await user.click(view.getByRole('button', SAVE_BUTTON));
    expect(view.getByText('Say when it starts and ends.')).toBeInTheDocument();
    fireEvent.change(view.getByLabelText('Starts'), { target: { value: '2027-03-01T19:00' } });
    fireEvent.change(view.getByLabelText('Ends'), { target: { value: '2027-03-01T18:00' } });
    await user.click(view.getByRole('button', SAVE_BUTTON));
    expect(view.getByText('It has to end after it starts.')).toBeInTheDocument();
    fireEvent.change(view.getByLabelText('Ends'), { target: { value: '2027-03-01T21:00' } });
    await user.type(view.getByLabelText('Places (blank for no limit)'), '0');
    await user.click(view.getByRole('button', SAVE_BUTTON));
    expect(view.getByText('Places is a whole number, at least 1, or blank for no limit.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.clear(view.getByLabelText('Places (blank for no limit)'));
    await user.click(view.getByLabelText('Guests see who else is invited'));
    await user.click(view.getByRole('button', SAVE_BUTTON));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Quiz night',
        place: null,
        capacity: null,
        guests_see_each_other: true,
        user_ids: [],
      }),
    );
  });

  it('starts from the gathering being changed, and says what turning guests’ view on shows', () => {
    const view = renderGatherings(
      <GatheringForm initial={rowOf(gatheringsFixture().gatherings, 'g-picnic')} submitLabel={SAVE} onSubmit={vi.fn()} />,
    );
    expect(view.getByLabelText('Title')).toHaveValue('Picnic in the park');
    expect(view.getByLabelText('Places (blank for no limit)')).toHaveValue(2);
    expect(view.queryByRole('group', { name: 'Invite' })).not.toBeInTheDocument();
    expect(view.getByText(/also shows the answers already given/)).toBeInTheDocument();
  });

  it('shows why the server refused it', async () => {
    const user = userEvent.setup();
    const view = renderGatherings(
      <GatheringForm
        initial={rowOf(gatheringsFixture().gatherings, 'g-picnic')}
        submitLabel={SAVE}
        onSubmit={async () => Promise.reject(new Error('It was called off'))}
      />,
    );
    await user.click(view.getByRole('button', SAVE_BUTTON));
    expect(await view.findByText('It was called off')).toBeInTheDocument();
  });
});
