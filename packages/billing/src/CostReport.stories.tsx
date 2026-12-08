// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { billingFixture, billingHandlers } from './billing.mocks';
import { CostReport } from './CostReport';

const meta: Meta<typeof CostReport> = {
  title: 'billing/CostReport',
  component: CostReport,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: billingHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof CostReport>;

/** The user's own spend and their team's, by month. */
export const Monthly: Story = {};

/** A team member who administers nothing: an empty report. */
export const NothingToSee: Story = {
  parameters: { msw: { handlers: billingHandlers({ ...billingFixture(), tenants: [] }) } },
};
