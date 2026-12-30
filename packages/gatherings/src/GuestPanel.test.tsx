// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, guestOf, ME, seenBy } from './gatherings.mocks';
import type { Gathering } from './gatheringsModel';
import { GuestPanel } from './GuestPanel';
import { renderGatherings } from './testing.mocks';

const DINNER = 'g-dinner';
const ANSWER_FORM = { name: 'Your answer' };

describe('GuestPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers and hands the gathering as it now stands to the page', async () => {
    const store = gatheringsFixture();
    const held = rowOf(store.gatherings, DINNER);
    const onChanged = vi.fn<(changed?: Gathering) => void>();
    const user = userEvent.setup();
    const view = renderGatherings(
      <GuestPanel gathering={seenBy(held, ME)} you={guestOf(held, ME)} ended={false} onChanged={onChanged} />,
      store,
    );
    await user.click(view.getByRole('radio', { name: 'Maybe' }));
    await user.click(view.getByRole('button', { name: 'Send answer' }));
    await vi.waitFor(() => {
      expect(onChanged.mock.lastCall?.[0]?.you?.answer).toBe('maybe');
    });
  });

  it('shows only where they stood once it is over or called off', () => {
    const held = rowOf(gatheringsFixture().gatherings, 'g-picnic');
    const view = renderGatherings(
      <GuestPanel gathering={seenBy(held, 'u-cy')} you={guestOf(held, 'u-cy')} ended onChanged={vi.fn()} />,
    );
    expect(view.getByRole('status')).toHaveTextContent('On the waitlist, number 1');
    expect(view.queryByRole('form', ANSWER_FORM)).not.toBeInTheDocument();
    expect(view.queryByRole('form', { name: 'Propose another time' })).not.toBeInTheDocument();
  });

  it('lists their own proposals with how the host answered', () => {
    const held = rowOf(gatheringsFixture().gatherings, 'g-picnic');
    const view = renderGatherings(
      <GuestPanel gathering={seenBy(held, 'u-bo')} you={guestOf(held, 'u-bo')} ended={false} onChanged={vi.fn()} />,
    );
    expect(view.getByRole('list', { name: 'Times you proposed' })).toHaveTextContent('Waiting for the host');
    expect(view.getByRole('form', ANSWER_FORM)).toBeInTheDocument();
  });
});
