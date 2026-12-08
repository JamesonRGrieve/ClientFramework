// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LegalHolds } from './LegalHolds';
import { privacyFixture } from './privacy.mocks';
import { renderPrivacy } from './testing.mocks';

const RELEASE_REASON = 'Case closed';

async function lookUp(user: UserEvent, view: ReturnType<typeof renderPrivacy>, userId: string): Promise<HTMLElement> {
  await user.type(view.getByLabelText('User ID'), userId);
  await user.click(view.getByRole('button', { name: 'Look up' }));
  return view.findByRole('region', { name: `Legal hold on ${userId}` });
}

describe('LegalHolds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a hold in place, and releases it for a reason', async () => {
    const store = privacyFixture();
    const user = userEvent.setup();
    const view = renderPrivacy(<LegalHolds />, store);
    const region = await lookUp(user, view, 'held-user');
    expect(await within(region).findByRole('status')).toHaveTextContent('Under a legal hold');
    expect(within(region).getByRole('status')).toHaveTextContent('Subpoena 2026-114');
    await user.click(within(region).getByRole('button', { name: 'Release the hold' }));
    expect(within(region).getByRole('alert')).toHaveTextContent('Say why the hold is released.');
    await user.type(within(region).getByLabelText('Why it is released'), RELEASE_REASON);
    await user.click(within(region).getByRole('button', { name: 'Release the hold' }));
    await vi.waitFor(() => {
      expect(within(region).getByRole('status')).toHaveTextContent('Not under a legal hold.');
    });
    expect(within(region).getByRole('status')).toHaveTextContent(RELEASE_REASON);
    expect(store.holds.find((hold) => hold.user_id === 'held-user')).toMatchObject({
      held: false,
      release_reason: RELEASE_REASON,
    });
  });

  it('places a hold on a user who has none, with the last release beside it', async () => {
    const store = privacyFixture();
    const user = userEvent.setup();
    const view = renderPrivacy(<LegalHolds />, store);
    const region = await lookUp(user, view, 'released-user');
    expect(await within(region).findByRole('status')).toHaveTextContent('Audit closed');
    await user.type(within(region).getByLabelText('Why the data is held'), 'Litigation');
    await user.click(within(region).getByRole('button', { name: 'Place a hold' }));
    await vi.waitFor(() => {
      expect(within(region).getByRole('status')).toHaveTextContent('Under a legal hold');
    });
    expect(store.holds.find((hold) => hold.user_id === 'released-user')).toMatchObject({ held: true, reason: 'Litigation' });
  });

  it('asks nothing until there is a user to look up', () => {
    const view = renderPrivacy(<LegalHolds />);
    expect(view.getByRole('button', { name: 'Look up' })).toBeDisabled();
    expect(view.queryByRole('region', { name: /^Legal hold on/ })).toBeNull();
  });
});
