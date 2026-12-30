// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AgentCopyFunctions, ImportAgent } from './AgentCopies';
import { AGENT_ID, agentHandlers } from './agents.mocks';

const meta: Meta<typeof AgentCopyFunctions> = {
  title: 'ai-agents/AgentCopies',
  component: AgentCopyFunctions,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered', msw: { handlers: agentHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof AgentCopyFunctions>;

/** Cloning the agent shown, or saving it as a file. */
export const CloneOrSave: Story = { args: { agentId: AGENT_ID } };

/** Loading an agent from a file; choose a file an export saved. */
export const LoadFromAFile: Story = {
  render: function ImportAgentStory() {
    return <ImportAgent />;
  },
};
