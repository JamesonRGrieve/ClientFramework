// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingPage } from './loading-page';

describe('LoadingPage', () => {
  it('shows the page’s own heading over rows announced as loading', () => {
    render(<LoadingPage title='Plans' description='What you have planned together.' />);
    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument();
    expect(screen.getByText('What you have planned together.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });
});
