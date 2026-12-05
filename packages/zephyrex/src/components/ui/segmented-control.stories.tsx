// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { type Segment, SegmentedControl } from './segmented-control';

type Answer = 'yes' | 'maybe' | 'no';
const OPTIONS: readonly Segment<Answer>[] = [
  { value: 'yes', label: 'Yes', tone: 'positive' },
  { value: 'maybe', label: 'Maybe', tone: 'caution' },
  { value: 'no', label: 'No', tone: 'negative' },
];

function Controlled({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const [value, setValue] = useState<Answer | null>(null);
  return <SegmentedControl label='Interest' options={OPTIONS} value={value} onChange={setValue} size={size} />;
}

const meta: Meta<typeof Controlled> = {
  title: 'UI/SegmentedControl',
  component: Controlled,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof Controlled>;

/** Toned answers: a tap chooses one, and it takes its meaning's colour. */
export const Toned: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText('Maybe'));
    await expect(canvas.getByRole('radio', { name: 'Maybe' })).toBeChecked();
  },
};

/** The small size, which grows under a finger on a touch screen. */
export const Small: Story = { args: { size: 'sm' } };
