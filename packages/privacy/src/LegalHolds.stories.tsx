// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { LegalHolds } from './LegalHolds';
import { privacyHandlers } from './privacy.mocks';

/** Look up `held-user` to see a hold in place, or `released-user` for one released. */
const meta: Meta<typeof LegalHolds> = {
  title: 'privacy/LegalHolds',
  component: LegalHolds,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: privacyHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof LegalHolds>;

export const Empty: Story = {};
