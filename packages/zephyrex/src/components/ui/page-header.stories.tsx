// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { Badge } from './badge';
import { Button } from './button';
import { PageHeader } from './page-header';

const meta: Meta<typeof PageHeader> = {
  title: 'ui/PageHeader',
  component: PageHeader,
  parameters: { layout: 'padded' },
  args: { title: 'People', description: 'Everyone you have recorded.' },
};
export default meta;

type Story = StoryObj<typeof PageHeader>;

export const TitleOnly: Story = { args: { description: undefined } };

export const WithAction: Story = {
  args: { actions: <Button>Add person</Button>, meta: '7 people' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'People' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Add person' })).toBeInTheDocument();
  },
};

/** A detail page: a link back up to its list, above the title. */
export const WithBack: Story = {
  args: {
    title: 'Ada Lovelace',
    description: 'Born 10 December 1815.',
    back: { href: '/genealogy', label: 'Family tree' },
    actions: <Button variant='outline'>Edit</Button>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Family tree' })).toHaveAttribute('href', '/genealogy');
  },
};

/** A list's count beside its title, outside the heading's name. */
export const WithCount: Story = {
  args: { titleAside: <Badge variant='secondary'>12</Badge> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'People' })).toBeInTheDocument();
    await expect(canvas.getByText('12')).toBeInTheDocument();
  },
};

/** A long unbroken title, a subscription's feed URL, wraps in a narrow column. */
export const LongTitle: Story = {
  args: {
    title: 'https://calendar.example.com/feeds/a1b2c3d4e5f6a7b8c9d0/holidays-and-observances.ics',
    description: 'A calendar you subscribe to.',
  },
  render: (args) => (
    <div className='max-w-xs'>
      <PageHeader {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading', { level: 1 });
    // Wrapped, not overflowing its column.
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  },
};
