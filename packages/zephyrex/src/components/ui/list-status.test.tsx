// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ListStatus } from './list-status';

const EMPTY = 'You have no agents yet.';

describe('ListStatus', () => {
  it('shows placeholder rows while loading, announced as a busy status', () => {
    const { container } = render(<ListStatus loading>{EMPTY}</ListStatus>);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Loading');
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it('takes the row count and the spoken label', () => {
    const { container } = render(
      <ListStatus loading rows={5} label='Loading agents'>
        {EMPTY}
      </ListStatus>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading agents');
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(5);
  });

  it('says why the list is empty once loaded, as a muted line', () => {
    render(<ListStatus loading={false}>{EMPTY}</ListStatus>);
    expect(screen.getByText(EMPTY)).toHaveClass('text-sm', 'text-muted-foreground');
    expect(screen.queryByRole('status')).toBeNull();
  });
});
