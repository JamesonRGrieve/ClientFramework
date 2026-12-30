// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { fireEvent, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, ME, PEOPLE } from './gatherings.mocks';
import { GatheringView } from './GatheringView';
import { renderGatherings } from './testing.mocks';

const PICNIC = 'g-picnic';
const DINNER = 'g-dinner';
const GOING = { name: 'Going' };
const SEND = { name: 'Send answer' };
const SAVE_DETAILS = 'Save the details';

describe('GatheringView, for the host', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows each guest’s answer and turn in line, with their notes', async () => {
    const view = renderGatherings(<GatheringView id={PICNIC} people={PEOPLE} />);
    const guests = await view.findByRole('list', { name: 'Guests' });
    expect(
      within(guests)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      expect.stringContaining('Ada: Going, with a place'),
      expect.stringContaining('Bo: Going, with a place“Bringing lemonade”'),
      expect.stringContaining('Cy: On the waitlist, number 1'),
    ]);
    expect(view.getByText('2 of 2 places taken, 1 waiting, 0 maybe, 0 can’t go, 0 not answered')).toBeInTheDocument();
    expect(view.getByText('You are the host.')).toBeInTheDocument();
  });

  it('accepts a proposed time, which moves it and asks everyone again', async () => {
    const store = gatheringsFixture();
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={PICNIC} people={PEOPLE} />, store);
    const proposals = await view.findByRole('list', { name: 'Other times proposed' });
    expect(proposals).toHaveTextContent('“Sunday suits more of us”');
    await user.click(within(proposals).getByRole('button', { name: 'Accept this time' }));
    expect(await view.findByText(/3 not answered$/)).toBeInTheDocument();
    expect(rowOf(store.gatherings, PICNIC).starts_at).toBe('2027-06-13T18:00:00Z');
    expect(view.queryByRole('list', { name: 'Other times proposed' })).not.toBeInTheDocument();
  });

  it('invites more in one request, uninvites, and changes the details', async () => {
    const store = gatheringsFixture();
    store.gatherings = store.gatherings.map((held) =>
      held.id === PICNIC ? { ...held, guests: held.guests.filter(({ user_id: id }) => id !== 'u-cy') } : held,
    );
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={PICNIC} people={PEOPLE} />, store);
    await user.click(await view.findByLabelText('Cy'));
    await user.click(view.getByRole('button', { name: 'Invite' }));
    expect(await view.findByRole('button', { name: 'Uninvite Cy' })).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Uninvite Ada' }));
    await vi.waitFor(() => {
      expect(rowOf(store.gatherings, PICNIC).guests.map(({ user_id: id }) => id)).toEqual(['u-bo', 'u-cy']);
    });
    await user.click(view.getByRole('button', { name: 'Change the details' }));
    const form = view.getByRole('form', { name: SAVE_DETAILS });
    const place = within(form).getByLabelText('Place');
    await user.clear(place);
    await user.type(place, 'The river valley');
    await user.click(within(form).getByRole('button', { name: SAVE_DETAILS }));
    expect(await view.findByText('The river valley')).toBeInTheDocument();
    expect(view.queryByRole('form', { name: SAVE_DETAILS })).not.toBeInTheDocument();
  });

  it('calls it off after asking, then offers to try the calendars that still show it', async () => {
    const store = gatheringsFixture();
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={PICNIC} people={PEOPLE} />, store);
    await user.click(await view.findByRole('button', { name: 'Call it off' }));
    await user.click(view.getByRole('button', { name: 'Yes, call it off' }));
    expect(await view.findByText('It was called off.')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Add to calendar' })).not.toBeInTheDocument();
    view.unmount();
    store.gatherings = store.gatherings.map((held) => (held.id === PICNIC ? { ...held, calendars_failed: 2 } : held));
    const again = renderGatherings(<GatheringView id={PICNIC} people={PEOPLE} />, store);
    expect(
      await again.findByText('2 calendars still show it: they could not be told it was called off.'),
    ).toBeInTheDocument();
    await user.click(again.getByRole('button', { name: 'Try the calendars again' }));
    await vi.waitFor(() => {
      expect(rowOf(store.gatherings, PICNIC).calendars_failed).toBe(0);
    });
  });
});

describe('GatheringView, for a guest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for a choice, then answers with a note and says where they stand', async () => {
    const store = gatheringsFixture();
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={DINNER} people={PEOPLE} />, store);
    expect(await view.findByRole('status')).toHaveTextContent('Not answered');
    await user.click(view.getByRole('button', SEND));
    expect(view.getByText('Choose going, maybe or can’t go.')).toBeInTheDocument();
    const group = view.getByRole('radiogroup', { name: 'Are you going?' });
    await user.click(within(group).getByRole('radio', GOING));
    expect(within(group).getByRole('radio', GOING)).toBeChecked();
    await user.type(view.getByLabelText('A note for the host'), 'Bringing pie');
    await user.click(view.getByRole('button', SEND));
    await vi.waitFor(() => {
      expect(view.getAllByRole('status')[0]).toHaveTextContent('Going, with a place');
    });
    expect(rowOf(store.gatherings, DINNER).guests).toContainEqual(
      expect.objectContaining({ user_id: ME, answer: 'yes', note: 'Bringing pie' }),
    );
    expect(view.queryByRole('list', { name: 'Guests' })).not.toBeInTheDocument();
  });

  it('shows their place in line when the places are taken', async () => {
    const store = gatheringsFixture();
    store.gatherings = store.gatherings.map((held) => (held.id === DINNER ? { ...held, capacity: 1 } : held));
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={DINNER} people={PEOPLE} />, store);
    await user.click(within(await view.findByRole('radiogroup', { name: 'Are you going?' })).getByRole('radio', GOING));
    await user.click(view.getByRole('button', SEND));
    await vi.waitFor(() => {
      expect(view.getAllByRole('status')[0]).toHaveTextContent('On the waitlist, number 1');
    });
  });

  it('proposes another time and lists it as waiting for the host', async () => {
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={DINNER} people={PEOPLE} />);
    const form = await view.findByRole('form', { name: 'Propose another time' });
    await user.click(within(form).getByRole('button', { name: 'Propose this time' }));
    expect(within(form).getByText('Give a start, and an end after it.')).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Could start'), { target: { value: '2027-07-02T19:00' } });
    fireEvent.change(within(form).getByLabelText('Could end'), { target: { value: '2027-07-02T21:00' } });
    await user.type(within(form).getByLabelText('Why this time'), 'Friday is free');
    await user.click(within(form).getByRole('button', { name: 'Propose this time' }));
    expect(await view.findByRole('list', { name: 'Times you proposed' })).toHaveTextContent('Waiting for the host');
  });

  it('adds it to their calendar, and offers a file for any other', async () => {
    const user = userEvent.setup();
    const view = renderGatherings(<GatheringView id={DINNER} people={PEOPLE} />);
    const file = await view.findByRole('link', { name: 'Download for another calendar' });
    expect(file).toHaveAttribute('download', 'Dinner at Ada’s.ics');
    expect(decodeURIComponent(file.getAttribute('href') ?? '')).toContain('SUMMARY:Dinner at Ada’s');
    await user.click(view.getByRole('button', { name: 'Add to calendar' }));
    expect(await view.findByText('It is in your calendar, and it will follow any change.')).toBeInTheDocument();
    expect(await view.findByText('It is in your calendar.')).toBeInTheDocument();
  });
});
