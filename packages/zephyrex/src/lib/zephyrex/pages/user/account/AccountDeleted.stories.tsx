// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { AccountDeleted } from './AccountDeleted';

const meta: Meta<typeof AccountDeleted> = {
  title: 'zephyrex/Account/AccountDeleted',
  component: AccountDeleted,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered' },
  args: { onSignOut: fn() },
};
export default meta;

type Story = StoryObj<typeof AccountDeleted>;

export const Default: Story = {
  args: { retained: { billing: '2033-12-31T00:00:00Z', audit_log: 'forever' } },
};

export const NothingKept: Story = { args: { retained: {} } };
