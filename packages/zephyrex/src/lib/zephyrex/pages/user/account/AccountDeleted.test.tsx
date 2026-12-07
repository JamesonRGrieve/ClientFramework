// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AccountDeleted } from './AccountDeleted';

const KEPT = 'What is kept';

describe('AccountDeleted', () => {
  it('lists each kept category with the day it goes, or that it is kept indefinitely', () => {
    const view = render(
      <AccountDeleted retained={{ billing: '2033-12-31T23:30:00', audit_log: 'forever' }} onSignOut={vi.fn()} />,
    );
    const items = within(view.getByRole('list', { name: KEPT })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Audit log\s*kept indefinitely$/),
      expect.stringMatching(/^Billing\s*until /),
    ]);
    // A time without a zone is UTC: late on the 31st there is still the 31st, wherever the reader is.
    const until = view.getByText((_, element) => element?.tagName === 'TIME');
    expect(until).toHaveAttribute('datetime', '2033-12-31T23:30:00');
    expect(until).toHaveTextContent('31');
  });

  it('says nothing is kept when the server keeps nothing', () => {
    const view = render(<AccountDeleted retained={{}} onSignOut={vi.fn()} />);
    expect(view.getByText('Nothing about you is kept.')).toBeInTheDocument();
    expect(view.queryByRole('list', { name: KEPT })).toBeNull();
  });

  it('signs out when asked', async () => {
    const onSignOut = vi.fn();
    const user = userEvent.setup();
    const view = render(<AccountDeleted retained={{}} onSignOut={onSignOut} />);
    await user.click(view.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });
});
