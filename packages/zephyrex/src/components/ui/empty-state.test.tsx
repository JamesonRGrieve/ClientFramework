// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  it('names what will appear and offers the action that starts it', () => {
    render(
      <EmptyState icon={<svg />} title='No gifts yet' action={<button type='button'>Add a gift</button>}>
        Ideas you save show up here.
      </EmptyState>,
    );
    expect(screen.getByRole('heading', { name: 'No gifts yet' })).toBeInTheDocument();
    expect(screen.getByText('Ideas you save show up here.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a gift' })).toBeInTheDocument();
  });

  it('keeps the preview decorative', () => {
    const { container } = render(<EmptyState title='Nothing here' preview={<p>Sample row</p>} />);
    expect(screen.getByText('Sample row').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
  });
});
