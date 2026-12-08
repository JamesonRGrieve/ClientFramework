// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper, withSession } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { entitlementsFixture, entitlementsHandlers } from './entitlements.mocks';
import { limitText, PlanSeats } from './PlanSeats';
import { renderEntitlements } from './testing.mocks';

const GIVE_SEAT = 'Give a seat';
const ACCOUNT_ID = 'Account ID';

describe('limitText', () => {
  it('reads null as unlimited', () => {
    expect(limitText(null)).toBe('Unlimited');
    expect(limitText(20)).toBe('20');
  });
});

describe('PlanSeats', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('shows a plain member whose seats the server refuses (403) no seats, not a problem', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fetchFrom([
          http.get('*/v1/entitlement/seats', () => HttpResponse.json({ detail: 'Forbidden' }, { status: 403 })),
          ...entitlementsHandlers(entitlementsFixture()),
        ]),
      ),
    );
    const view = render(
      <TestWrapper>
        <PlanSeats />
      </TestWrapper>,
    );
    expect(await view.findByText('No seats given yet.')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: /retry|try again/iu })).toBeNull();
  });

  it('shows the plan, what it unlocks and its limits', async () => {
    const view = renderEntitlements(<PlanSeats />);
    expect(await view.findByText('team')).toBeInTheDocument();
    expect(
      within(view.getByRole('list', { name: 'Included' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['export', 'shared-calendars']);
    const limits = view.getByLabelText('Limits');
    expect(limits.textContent).toBe('projects20storage_gbUnlimited');
  });

  it('gives a seat while any are left, and takes one back', async () => {
    const store = entitlementsFixture();
    const user = userEvent.setup();
    const view = renderEntitlements(<PlanSeats />, store);
    expect(await view.findByRole('heading', { name: 'Seats: 1 of 3 given' })).toBeInTheDocument();
    const form = await view.findByRole('form', { name: GIVE_SEAT });
    await user.click(within(form).getByRole('button', { name: GIVE_SEAT }));
    expect(view.getByText('Enter the account to share with.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText(ACCOUNT_ID), 'user-kim');
    await user.click(within(form).getByRole('button', { name: GIVE_SEAT }));
    await vi.waitFor(() => {
      expect(store.seats.map((seat) => seat.user_id)).toEqual(['user-sam', 'user-kim']);
    });
    expect(await view.findByRole('heading', { name: 'Seats: 2 of 3 given' })).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Take back the seat from user-sam' }));
    await vi.waitFor(() => {
      expect(store.seats.map((seat) => seat.user_id)).toEqual(['user-kim']);
    });
  });

  it('takes back a seat changed elsewhere only when asked again', async () => {
    const store = entitlementsFixture();
    const user = userEvent.setup();
    const view = renderEntitlements(<PlanSeats />, store);
    const takeBack = await view.findByRole('button', { name: 'Take back the seat from user-sam' });
    // Moved on after the page read it.
    store.seats = store.seats.map((seat) => ({ ...seat, updated_at: '2026-12-02T09:00:00' }));
    await user.click(takeBack);
    expect(await view.findByText('Someone changed this after you opened it')).toBeInTheDocument();
    expect(store.seats).toHaveLength(1);
    await user.click(view.getByRole('button', { name: 'Take it back anyway' }));
    await vi.waitFor(() => {
      expect(store.seats).toEqual([]);
    });
  });

  it('says why the server refused a seat', async () => {
    const user = userEvent.setup();
    const view = renderEntitlements(<PlanSeats />);
    const form = await view.findByRole('form', { name: GIVE_SEAT });
    await user.type(within(form).getByLabelText(ACCOUNT_ID), 'user-sam');
    await user.click(within(form).getByRole('button', { name: GIVE_SEAT }));
    expect(await view.findByText('That account already has your seat')).toBeInTheDocument();
  });

  it('says so when the account is not one the giver can see', async () => {
    const store = entitlementsFixture();
    store.unseen = ['user-stranger'];
    const user = userEvent.setup();
    const view = renderEntitlements(<PlanSeats />, store);
    const form = await view.findByRole('form', { name: GIVE_SEAT });
    await user.type(within(form).getByLabelText(ACCOUNT_ID), 'user-stranger');
    await user.click(within(form).getByRole('button', { name: GIVE_SEAT }));
    expect(await view.findByText('User not found')).toBeInTheDocument();
    expect(store.seats.map((seat) => seat.user_id)).toEqual(['user-sam']);
  });

  it('offers no seats once they are all given', async () => {
    const store = entitlementsFixture();
    store.entitlement = { ...store.entitlement, seats: 1 };
    const view = renderEntitlements(<PlanSeats />, store);
    expect(await view.findByRole('heading', { name: 'Seats: 1 of 1 given' })).toBeInTheDocument();
    expect(view.queryByRole('form', { name: GIVE_SEAT })).toBeNull();
  });

  it('shows a shared seat’s plan without seats or upgrades of its own', async () => {
    const store = entitlementsFixture();
    store.entitlement = { ...store.entitlement, via_seat_from: 'user-owner' };
    const view = renderEntitlements(<PlanSeats />, store);
    expect(await view.findByText('Shared seat')).toBeInTheDocument();
    expect(view.queryByRole('heading', { name: /^Seats/ })).toBeNull();
    expect(view.queryByRole('heading', { name: 'Upgrades' })).toBeNull();
  });

  it('lists other plans for sale, bought through the app’s checkout', async () => {
    const user = userEvent.setup();
    const checkout = vi.fn((product: { description: string }, done: () => void) => (
      <button type='button' onClick={done}>
        Pay for {product.description}
      </button>
    ));
    const view = renderEntitlements(<PlanSeats checkout={checkout} />);
    const forSale = await view.findByRole('list', { name: 'For sale' });
    // The current plan and a product bought for something else are not offered here.
    expect(
      within(forSale)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual(['Business plan']);
    expect(within(forSale).getByText('$49.00')).toBeInTheDocument();
    await user.click(within(forSale).getByRole('button', { name: 'Buy' }));
    await user.click(view.getByRole('button', { name: 'Pay for Business plan' }));
    expect(within(forSale).getByRole('button', { name: 'Buy' })).toBeInTheDocument();
  });

  it('lists what is for sale without a Buy button when the app takes no payments', async () => {
    const view = renderEntitlements(<PlanSeats />);
    await view.findByRole('list', { name: 'For sale' });
    expect(view.queryByRole('button', { name: 'Buy' })).toBeNull();
  });
});
