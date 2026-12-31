// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AgentKeys } from './AgentKeys';
import { AGENT_ID, agentHandlers, agentKeyHandlers } from './agents.mocks';

const meta: Meta<typeof AgentKeys> = {
  title: 'ai-agents/AgentKeys',
  component: AgentKeys,
  args: { agentId: AGENT_ID },
  parameters: {
    nextjs: { appDirectory: true },
    layout: 'padded',
    msw: {
      handlers: [
        ...agentKeyHandlers([
          {
            id: 'key-report',
            name: 'Nightly report',
            created_at: '2026-12-01T09:00:00',
            updated_at: '2026-12-01T09:00:00.000001',
            last_used_at: '2026-12-30T02:00:00',
            limited_to: `agent:${AGENT_ID}`,
          },
        ]),
        ...agentHandlers(),
      ],
    },
  },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof AgentKeys>;

/** An agent a nightly job asks with its own key. */
export const WithAKey: Story = {};

/** An agent no program can ask yet: issuing its first key shows it once, with the call to make. */
export const NoKeysYet: Story = {
  parameters: { msw: { handlers: [...agentKeyHandlers([]), ...agentHandlers()] } },
};

/** A server without API keys: no program can ask any agent. */
export const ServerWithoutKeys: Story = { parameters: { msw: { handlers: agentHandlers() } } };
