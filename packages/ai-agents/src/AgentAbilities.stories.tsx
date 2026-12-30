// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AgentAbilities } from './AgentAbilities';
import { AGENT_ID, agentHandlers } from './agents.mocks';

const meta: Meta<typeof AgentAbilities> = {
  title: 'ai-agents/AgentAbilities',
  component: AgentAbilities,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered', msw: { handlers: agentHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof AgentAbilities>;

export const OneGranted: Story = { args: { agentId: AGENT_ID } };

/** An agent loaded from a file, or cloned from one: the warning comes first. */
export const Imported: Story = { args: { agentId: AGENT_ID, imported: true } };
