// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { Gift } from 'lucide-react';
import { Button } from './button';
import { EmptyState } from './empty-state';

const meta: Meta<typeof EmptyState> = {
  title: 'UI/EmptyState',
  component: EmptyState,
  tags: ['autodocs'],
  args: { title: 'No gifts yet', icon: <Gift />, children: 'Ideas you save for someone show up here.' },
};

export default meta;
type Story = StoryObj<typeof EmptyState>;

/** An empty list with the action that starts it. */
export const WithAction: Story = { args: { action: <Button>Add a gift</Button> } };

/** With a faint picture of the filled list behind it. */
export const WithPreview: Story = {
  args: {
    action: <Button>Add a gift</Button>,
    preview: (
      <ul className='grid gap-2 p-4 text-left'>
        <li className='rounded border p-3'>Concert tickets</li>
        <li className='rounded border p-3'>A good notebook</li>
      </ul>
    ),
  },
};
