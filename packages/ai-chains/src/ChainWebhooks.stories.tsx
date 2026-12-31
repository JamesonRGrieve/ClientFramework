// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { CHAIN_ID, chainHandlers, chainsFixture } from './chains.mocks';
import { ChainWebhooks } from './ChainWebhooks';

const meta: Meta<typeof ChainWebhooks> = {
  title: 'ai-chains/ChainWebhooks',
  component: ChainWebhooks,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered', msw: { handlers: chainHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { target: { kind: 'chain', id: CHAIN_ID } },
};
export default meta;

type Story = StoryObj<typeof ChainWebhooks>;

export const ForAChain: Story = {};

export const ForAPrompt: Story = { args: { target: { kind: 'prompt', id: 'brief' } } };

export const NoWebhooks: Story = {
  parameters: { msw: { handlers: chainHandlers({ ...chainsFixture(), webhooks: [] }) } },
};
