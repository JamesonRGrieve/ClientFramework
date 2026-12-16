// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { emailVerificationHandlers, emailVerificationStore } from './emailVerification.mocks';
import { EmailVerification } from './EmailVerification';

const meta: Meta<typeof EmailVerification> = {
  title: 'auth-email-verification/EmailVerification',
  component: EmailVerification,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: emailVerificationHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof EmailVerification>;

export const NotVerified: Story = {};

export const Verified: Story = {
  parameters: { msw: { handlers: emailVerificationHandlers(emailVerificationStore({ verified: true })) } },
};

export const TooManyLinks: Story = {
  parameters: { msw: { handlers: emailVerificationHandlers(emailVerificationStore({ limit: 0 })) } },
};
