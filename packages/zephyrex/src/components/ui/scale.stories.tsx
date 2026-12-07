// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Scale } from './scale';

const MOODS = ['Awful', 'Low', 'Okay', 'Good', 'Great'] as const;
/** Moods red through amber to green, as an app's mood history might colour them. */
const MOOD_TONES = {
  1: 'oklch(0.63 0.22 25)',
  2: 'oklch(0.7 0.17 50)',
  3: 'oklch(0.8 0.16 85)',
  4: 'oklch(0.75 0.17 130)',
  5: 'oklch(0.68 0.17 150)',
};

function Mood({ tones }: { tones?: Record<number, string> }): React.JSX.Element {
  const [mood, setMood] = useState('2');
  return (
    <div className='grid max-w-sm gap-2'>
      <span id='mood-label' className='text-sm font-medium'>
        Mood
      </span>
      <Scale name='mood' labelledBy='mood-label' labels={MOODS} min={1} value={mood} onChange={setMood} tones={tones} />
    </div>
  );
}

const meta: Meta<typeof Scale> = {
  title: 'UI/Scale',
  component: Scale,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof Scale>;

/** Without tones: the chosen tile takes the primary tint. */
export const Plain: Story = { render: () => <Mood /> };

/** With tones: the chosen tile fills with its tone; the rest show theirs as a bar along the bottom. */
export const Toned: Story = {
  render: () => <Mood tones={MOOD_TONES} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: /Great/ }));
    await expect(canvas.getByRole('radio', { name: /Great/ })).toBeChecked();
  },
};
