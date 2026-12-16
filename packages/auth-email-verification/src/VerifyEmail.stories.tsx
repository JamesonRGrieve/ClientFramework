// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withAuthentication } from 'zephyrex/testing';
import { VerifyEmail } from './VerifyEmail';

// Opened without a `?token=`, the page explains the link is incomplete.
const meta: Meta<typeof VerifyEmail> = {
  title: 'auth-email-verification/VerifyEmail',
  component: VerifyEmail,
  parameters: { layout: 'centered', nextjs: { appDirectory: true } },
  decorators: [withAuthentication],
};
export default meta;

type Story = StoryObj<typeof VerifyEmail>;

export const WithoutToken: Story = {};
