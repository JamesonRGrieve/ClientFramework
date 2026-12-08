// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { recoveryQuestionsHandlers } from './recoveryQuestions.mocks';
import { RecoveryQuestions } from './RecoveryQuestions';

const meta: Meta<typeof RecoveryQuestions> = {
  title: 'auth-recovery-questions/RecoveryQuestions',
  component: RecoveryQuestions,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: recoveryQuestionsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof RecoveryQuestions>;

export const OneSet: Story = {};

export const NoneSet: Story = {
  parameters: { msw: { handlers: recoveryQuestionsHandlers({ questions: [] }) } },
};
