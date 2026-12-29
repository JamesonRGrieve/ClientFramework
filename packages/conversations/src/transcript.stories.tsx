// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { conversationHandlers, PLANS_ID } from './conversations.mocks';
import { TranscriptActions } from './transcript';

const meta: Meta<typeof TranscriptActions> = {
  title: 'conversations/TranscriptActions',
  component: TranscriptActions,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: conversationHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { conversationId: PLANS_ID, title: 'Engine plans' },
};
export default meta;

type Story = StoryObj<typeof TranscriptActions>;

export const Actions: Story = {};
