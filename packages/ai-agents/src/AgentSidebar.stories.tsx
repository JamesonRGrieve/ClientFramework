// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withContextSidebar, withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AGENT_ID, agentHandlers } from './agents.mocks';
import { AgentSidebar } from './AgentSidebar';

const meta: Meta<typeof AgentSidebar> = {
  title: 'ai-agents/AgentSidebar',
  component: AgentSidebar,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered', msw: { handlers: agentHandlers() } },
  decorators: [withContextSidebar, withSignedIn, withZephyrexApi],
  args: { agentId: AGENT_ID },
};
export default meta;

type Story = StoryObj<typeof AgentSidebar>;

export const Scribe: Story = {};
