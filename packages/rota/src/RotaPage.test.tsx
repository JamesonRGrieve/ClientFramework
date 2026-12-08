// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nth } from 'zephyrex/testing';
import { ALEX, emptyRotaStore, ME, rotaFixture, type RotaStore, SAM } from './rota.mocks';
import { SWAP_ANSWERED, SWAP_CHANGED_HANDS } from './rotaApi';
import { RotaPage } from './RotaPage';
import { renderRota } from './testing.mocks';

const WEEKS = 'Nights: the next two weeks';
const SWAPS = 'Nights: swaps';

/** Someone else's save of a cycle night after the page read it: a version the page hasn't seen. */
function changedElsewhere(store: RotaStore, id: string, userId: string): void {
  store.nights = store.nights.map((night) =>
    night.id === id ? { ...night, user_id: userId, updated_at: `2026-10-02T09:00:0${id.slice(-1)}` } : night,
  );
}

const PEOPLE = [
  { userId: ALEX, name: 'Alex' },
  { userId: SAM, name: 'Sam' },
];

describe('RotaPage', () => {
  beforeEach(() => {
    // Monday 5 October 2026: the open fourth night of the fixture's cycle.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 5, 12));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows whom the next two weeks are with, by the names the app knows', async () => {
    const view = renderRota(<RotaPage people={PEOPLE} />);
    const weeks = await view.findByRole('region', { name: WEEKS });
    const nights = await within(weeks).findAllByRole('listitem');
    expect(nights).toHaveLength(14);
    expect(nights[0]).toHaveAccessibleName('Mon 5 Oct: Open');
    expect(nights[1]).toHaveAccessibleName('Tue 6 Oct: Alex');
    expect(nights[2]).toHaveAccessibleName('Wed 7 Oct: Sam');
    // Today's tile says so in place of its weekday.
    expect(nights[0]).toHaveTextContent('Today');
    expect(view.getByText('Every 4 nights, from Mon 28 Sept')).toBeInTheDocument();
  });

  it('calls an account it has no name for “Someone”', async () => {
    const view = renderRota(<RotaPage />);
    const weeks = await view.findByRole('region', { name: WEEKS });
    expect((await within(weeks).findAllByRole('listitem'))[1]).toHaveAccessibleName('Tue 6 Oct: Someone');
  });

  it('accepts a night handed to you, and the schedule moves it', async () => {
    const store = rotaFixture();
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    const swaps = await view.findByRole('region', { name: SWAPS });
    expect(swaps).toHaveTextContent('Tue 6 Oct: from Alex to you');
    await userEvent.click(within(swaps).getByRole('button', { name: 'Accept' }));
    expect(await within(swaps).findByText('Accepted')).toBeInTheDocument();
    const weeks = view.getByRole('region', { name: WEEKS });
    await vi.waitFor(() => expect(within(weeks).getAllByRole('listitem')[1]).toHaveAccessibleName('Tue 6 Oct: You'));
    expect(within(weeks).getAllByRole('listitem')[1]).toHaveTextContent('Swapped');
    expect(store.swaps[0]?.status).toBe('accepted');
  });

  it('says plainly when the night changed hands after the swap was asked, and shows the rota as it stands', async () => {
    const store = rotaFixture();
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    const swaps = await view.findByRole('region', { name: SWAPS });
    // The owner gave Alex's Tuesday to Sam after Alex asked to hand it to you.
    store.nights = store.nights.map((night) => (night.day_index === 0 ? { ...night, user_id: SAM } : night));
    await userEvent.click(within(swaps).getByRole('button', { name: 'Accept' }));
    expect(await within(swaps).findByRole('alert')).toHaveTextContent(SWAP_CHANGED_HANDS);
    expect(store.swaps[0]?.status).toBe('pending');
    const weeks = view.getByRole('region', { name: WEEKS });
    await vi.waitFor(() => expect(within(weeks).getAllByRole('listitem')[1]).toHaveAccessibleName('Tue 6 Oct: Sam'));
  });

  it('says so when the swap was answered already', async () => {
    const store = rotaFixture();
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    const swaps = await view.findByRole('region', { name: SWAPS });
    store.swaps = store.swaps.map((swap) => ({ ...swap, status: 'declined' }));
    await userEvent.click(within(swaps).getByRole('button', { name: 'Accept' }));
    expect(await within(swaps).findByRole('alert')).toHaveTextContent(SWAP_ANSWERED);
  });

  it('asks for someone else’s night, and waits for them', async () => {
    const view = renderRota(<RotaPage people={PEOPLE} />);
    const weeks = await view.findByRole('region', { name: WEEKS });
    const sams = nth(await within(weeks).findAllByRole('listitem'), 2);
    await userEvent.click(within(sams).getByRole('button', { name: 'Ask for it' }));
    expect(await view.findByText('Waiting for Sam')).toBeInTheDocument();
  });

  it('opens a day’s actions under the phone strip when the day is tapped, and closes on a second tap', async () => {
    const view = renderRota(<RotaPage people={PEOPLE} />);
    const weeks = await view.findByRole('region', { name: WEEKS });
    const sams = nth(await within(weeks).findAllByRole('listitem'), 2);
    const day = within(sams).getByRole('button', { name: /^Choose / });
    await userEvent.click(day);
    expect(day).toHaveAttribute('aria-pressed', 'true');
    const label = day.getAttribute('aria-label')?.replace('Choose ', '') ?? '';
    const panel = within(weeks).getByRole('group', { name: label });
    expect(panel).toHaveTextContent('Sam');
    await userEvent.click(within(panel).getByRole('button', { name: 'Ask for it' }));
    expect(await view.findByText('Waiting for Sam')).toBeInTheDocument();
    expect(within(weeks).queryByRole('group', { name: label })).toBeNull();
  });

  it('hands your own night to someone', async () => {
    const store = rotaFixture();
    store.nights.push({ id: 'n3', rota_id: 'r1', day_index: 3, user_id: ME, created_at: null, updated_at: null });
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    // Two other people: the night's "Offer to…" menu lists them.
    await userEvent.click(await view.findByRole('button', { name: 'Offer to someone: Mon 5 Oct' }));
    await userEvent.click(await view.findByRole('menuitem', { name: 'Sam' }));
    expect(await view.findByText('Mon 5 Oct: from you to Sam')).toBeInTheDocument();
  });

  it('lets the owner set whom each night of the cycle is with', async () => {
    const store = rotaFixture();
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    await userEvent.click(await view.findByText('The cycle'));
    const fourth = view.getByRole('radiogroup', { name: 'Night 4 · Thu 1 Oct' });
    expect(within(fourth).getByRole('radio', { name: 'Open' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(fourth).getByRole('radio', { name: 'Sam' }));
    await vi.waitFor(() => expect(store.nights.find((night) => night.day_index === 3)?.user_id).toBe(SAM));
    await userEvent.click(
      within(view.getByRole('radiogroup', { name: 'Night 1 · Mon 28 Sept' })).getByRole('radio', { name: 'Open' }),
    );
    await vi.waitFor(() => expect(store.nights.find((night) => night.day_index === 0)).toBeUndefined());
  });

  it('holds a change to a cycle night changed elsewhere beside it as it is now, until the owner decides', async () => {
    const store = rotaFixture();
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    await userEvent.click(await view.findByText('The cycle'));
    // Someone else re-saved the third night after the page read it.
    changedElsewhere(store, 'n2', ALEX);
    await userEvent.click(
      within(view.getByRole('radiogroup', { name: 'Night 3 · Wed 30 Sept' })).getByRole('radio', { name: 'Sam' }),
    );
    expect(await view.findByText('Someone changed this after you opened it')).toBeInTheDocument();
    expect(view.getByText('Yours: Sam')).toBeInTheDocument();
    expect(view.getByText('Current: Alex')).toBeInTheDocument();
    expect(store.nights.find((night) => night.id === 'n2')?.user_id).toBe(ALEX);
    await userEvent.click(view.getByRole('button', { name: 'Save merged' }));
    await vi.waitFor(() => expect(store.nights.find((night) => night.id === 'n2')?.user_id).toBe(SAM));

    // Then gave the first to Sam, after the page read the rota again.
    changedElsewhere(store, 'n0', SAM);
    await userEvent.click(
      within(view.getByRole('radiogroup', { name: 'Night 1 · Mon 28 Sept' })).getByRole('radio', { name: 'Open' }),
    );
    await userEvent.click(await view.findByRole('button', { name: 'Leave it open anyway' }));
    await vi.waitFor(() => expect(store.nights.find((night) => night.id === 'n0')).toBeUndefined());
  });

  it('says so when the person a night goes to can no longer be seen, and leaves it open', async () => {
    const store = rotaFixture();
    // Sam left the team after the page loaded: the server answers 404, as if Sam had no account.
    store.unseen = [SAM];
    const view = renderRota(<RotaPage people={PEOPLE} />, store);
    await userEvent.click(await view.findByText('The cycle'));
    const fourth = view.getByRole('radiogroup', { name: 'Night 4 · Thu 1 Oct' });
    await userEvent.click(within(fourth).getByRole('radio', { name: 'Sam' }));
    expect(await view.findByText('User not found')).toBeInTheDocument();
    expect(store.nights.find((night) => night.day_index === 3)).toBeUndefined();
  });

  it('shows a member the rota without its cycle, and who keeps it', async () => {
    const store = rotaFixture();
    store.me = ALEX;
    const view = renderRota(<RotaPage people={[{ userId: ME, name: 'Jo' }]} />, store);
    expect(await view.findByText('Every 4 nights, from Mon 28 Sept · kept by Jo')).toBeInTheDocument();
    expect(view.queryByText('The cycle')).not.toBeInTheDocument();
  });

  it('lets the app put the start form behind something of its own', async () => {
    const view = renderRota(<RotaPage wrapStart={() => <p>Upgrade to start one</p>} />, emptyRotaStore());
    expect(await view.findByText('Upgrade to start one')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Start the rota' })).not.toBeInTheDocument();
  });

  it('starts a first rota', async () => {
    const store = emptyRotaStore();
    const view = renderRota(<RotaPage />, store);
    expect(await view.findByText('Start your first rota')).toBeInTheDocument();
    const cycle = view.getByLabelText('Nights before it repeats');
    await userEvent.clear(cycle);
    await userEvent.type(cycle, '2');
    await userEvent.click(view.getByRole('button', { name: 'Start the rota' }));
    expect(await view.findByText('Every 2 nights, from Mon 5 Oct')).toBeInTheDocument();
    expect(store.rotas[0]).toMatchObject({ name: 'Nights', cycle_days: 2, starts_on: '2026-10-05' });
  });
});
