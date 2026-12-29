// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { Replying } from './Replying';

/** The fixture with an agent writing a reply to the plans' first message. */
function writing(): ReturnType<typeof conversationsFixture> {
  const store = conversationsFixture();
  store.replying.push({ conversation_id: PLANS_ID, agent_id: 'agent-1', message_id: 'm1', since: '2026-12-29T19:00:00' });
  return store;
}

const meta: Meta<typeof Replying> = {
  title: 'conversations/Replying',
  component: Replying,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { conversationId: PLANS_ID },
};
export default meta;

type Story = StoryObj<typeof Replying>;

export const AgentWriting: Story = { parameters: { msw: { handlers: conversationHandlers(writing()) } } };

export const NobodyWriting: Story = { parameters: { msw: { handlers: conversationHandlers() } } };
