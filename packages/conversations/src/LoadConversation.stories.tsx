// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { conversationHandlers } from './conversations.mocks';
import { LoadConversation } from './LoadConversation';

const meta: Meta<typeof LoadConversation> = {
  title: 'conversations/LoadConversation',
  component: LoadConversation,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: conversationHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof LoadConversation>;

export const Empty: Story = {};
