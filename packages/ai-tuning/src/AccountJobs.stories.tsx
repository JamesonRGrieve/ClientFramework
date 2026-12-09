// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, userEvent, within } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AccountJobs } from './AccountJobs';
import { ACCOUNT_ID, tuningHandlers } from './tuning.mocks';

const meta: Meta<typeof AccountJobs> = {
  title: 'ai-tuning/AccountJobs',
  component: AccountJobs,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: tuningHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof AccountJobs>;

export const NothingChosen: Story = {};

/** The research account chosen: its three jobs, one started outside this app. */
export const AccountChosen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('option', { name: 'Research account' });
    await userEvent.selectOptions(canvas.getByLabelText('Account'), ACCOUNT_ID);
    await expect(await canvas.findByRole('list', { name: 'Jobs on the account' })).toBeInTheDocument();
  },
};
