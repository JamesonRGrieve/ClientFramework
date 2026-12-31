// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AgentModels } from './AgentModels';
import { AGENT_ID, agentHandlers, agentsFixture } from './agents.mocks';

const meta: Meta<typeof AgentModels> = {
  title: 'ai-agents/AgentModels',
  component: AgentModels,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: agentHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof AgentModels>;

/** An agent on its rotation, with one model switched off for it. */
export const OnItsRotation: Story = { args: { agentId: AGENT_ID, rotationId: 'fast' } };

/** An agent pinned to one model: it thinks only on that. */
export const Pinned: Story = {
  args: { agentId: AGENT_ID, rotationId: 'fast' },
  parameters: {
    msw: {
      handlers: agentHandlers({
        ...agentsFixture(),
        models: [
          {
            id: 'pia-local',
            agent_id: AGENT_ID,
            provider_instance_id: 'local',
            enabled: true,
            created_at: '2026-10-01T09:00:00',
            updated_at: null,
          },
        ],
      }),
    },
  },
};

/** A link to a model the user no longer sees, which can only be removed. */
export const ModelNoLongerSeen: Story = {
  args: { agentId: AGENT_ID, rotationId: null },
  parameters: { msw: { handlers: agentHandlers({ ...agentsFixture(), instances: [] }) } },
};
