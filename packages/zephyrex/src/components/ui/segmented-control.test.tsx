// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from './segmented-control';

const OPTIONS = [
  { value: 'yes', label: 'Yes', tone: 'positive' },
  { value: 'maybe', label: 'Maybe', tone: 'caution' },
  { value: 'no', label: 'No', tone: 'negative' },
] as const;

describe('SegmentedControl', () => {
  it('is a named radio group with the chosen option checked', () => {
    render(<SegmentedControl label='Interest' options={OPTIONS} value='maybe' onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup', { name: 'Interest' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Maybe' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Yes' })).not.toBeChecked();
  });

  it('reports a choice, and draws it in its tone', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label='Interest' options={OPTIONS} value={null} onChange={onChange} />);
    await userEvent.click(screen.getByText('No'));
    expect(onChange).toHaveBeenCalledWith('no');
    expect(screen.getByText('No').closest('label')).toHaveClass('has-[:checked]:bg-destructive');
  });

  it('takes no choice while disabled', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label='Interest' options={OPTIONS} value='yes' onChange={onChange} disabled />);
    await userEvent.click(screen.getByText('No'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-disabled', 'true');
  });
});
