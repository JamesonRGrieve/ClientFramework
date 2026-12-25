// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { ScrollArea } from './scroll-area';

const ROWS = Array.from({ length: 40 }, (_, index) => `Conversation ${String(index + 1)}`);

const meta: Meta<typeof ScrollArea> = {
  title: 'UI/ScrollArea',
  component: ScrollArea,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof ScrollArea>;

/** A list taller than its area: the bar floats over the rows while they scroll, and the rows never move aside. */
export const LongList: Story = {
  render: () => (
    <ScrollArea className='h-64 w-56 rounded-md border'>
      <ul className='grid'>
        {ROWS.map((row) => (
          <li key={row} className='truncate px-3 py-1.5 text-sm'>
            {row}
          </li>
        ))}
      </ul>
    </ScrollArea>
  ),
};
