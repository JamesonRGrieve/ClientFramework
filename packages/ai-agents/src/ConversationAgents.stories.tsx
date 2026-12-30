// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { agentHandlers, agentsFixture } from './agents.mocks';
import { ConversationAgents } from './ConversationAgents';

const meta: Meta<typeof ConversationAgents> = {
  title: 'ai-agents/ConversationAgents',
  component: ConversationAgents,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered', msw: { handlers: agentHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { conversationId: 'plans' },
};
export default meta;

type Story = StoryObj<typeof ConversationAgents>;

export const OneAgent: Story = {};

export const NoAgents: Story = { parameters: { msw: { handlers: agentHandlers({ ...agentsFixture(), seats: [] }) } } };
