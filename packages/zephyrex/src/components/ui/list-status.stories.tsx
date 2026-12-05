// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { ListStatus } from './list-status';

const meta: Meta<typeof ListStatus> = {
  title: 'UI/ListStatus',
  component: ListStatus,
  tags: ['autodocs'],
  args: { loading: false, children: 'You have no agents yet.' },
};

export default meta;
type Story = StoryObj<typeof ListStatus>;

/** Loaded and empty: one muted line saying why. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('You have no agents yet.')).toBeInTheDocument();
  },
};

/** Loading: placeholder rows, announced once to screen readers. */
export const Loading: Story = {
  args: { loading: true, label: 'Loading agents' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent('Loading agents');
  },
};
