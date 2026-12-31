// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { AgentAccounts } from './AgentAccounts';
import { ACCOUNTS_AGENT, ACCOUNTS_ME, accountHandlers, accountsFixture } from './agentAccounts.mocks';

const meta: Meta<typeof AgentAccounts> = {
  title: 'ai-agents/AgentAccounts',
  component: AgentAccounts,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: accountHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { agentId: ACCOUNTS_AGENT, ownerId: ACCOUNTS_ME },
};
export default meta;

type Story = StoryObj<typeof AgentAccounts>;

/** The agent's user: one work account connected at Google, the others to connect. */
export const ForItsUser: Story = {};

/** Nothing connected: it uses its user's accounts, the one last signed in with at each provider. */
export const NothingConnected: Story = {
  parameters: { msw: { handlers: accountHandlers({ ...accountsFixture(), connections: [] }) } },
};

/** Someone else who may change the agent: they can remove a connection, not make one. */
export const ForSomeoneElse: Story = { args: { ownerId: 'u-someone' } };
