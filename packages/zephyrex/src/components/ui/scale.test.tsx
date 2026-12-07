// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Scale } from './scale';

const MOODS = ['Awful', 'Low', 'Okay', 'Good', 'Great'] as const;
const RED = 'rgb(220, 38, 38)';
const TONE_BAR = '[data-tone-bar]';

function Mood({ tones }: { tones?: Record<number, string> }): React.JSX.Element {
  const [mood, setMood] = useState('');
  return (
    <>
      <span id='mood-label'>Mood</span>
      <Scale name='mood' labelledBy='mood-label' labels={MOODS} min={1} value={mood} onChange={setMood} tones={tones} />
    </>
  );
}

describe('Scale', () => {
  it('is a named radio group of the values, keeping the number for the word chosen', async () => {
    const user = userEvent.setup();
    render(<Mood />);
    expect(screen.getByRole('radiogroup', { name: 'Mood' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Good/ }));
    expect(screen.getByRole('radio', { name: /Good/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Good/ })).toHaveAttribute('value', '4');
  });

  it('is plain, with no tone bars, without tones', () => {
    const { container } = render(<Mood />);
    expect(container.querySelectorAll(TONE_BAR)).toHaveLength(0);
  });

  it('gives each toned value its tone and a bar, and leaves the others plain', () => {
    const { container } = render(<Mood tones={{ 1: RED, 5: 'rgb(22, 163, 74)' }} />);
    expect(container.querySelectorAll(TONE_BAR)).toHaveLength(2);
    const awful = screen.getByRole('radio', { name: /Awful/ }).closest('label');
    expect(awful?.style.getPropertyValue('--tone')).toBe(RED);
    const okay = screen.getByRole('radio', { name: /Okay/ }).closest('label');
    expect(okay?.style.getPropertyValue('--tone')).toBe('');
  });
});
