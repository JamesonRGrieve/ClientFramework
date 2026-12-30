// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withContextSidebar, withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { CHAIN_ID, chainHandlers } from './chains.mocks';
import { ChainSidebar } from './ChainSidebar';

const meta: Meta<typeof ChainSidebar> = {
  title: 'ai-chains/ChainSidebar',
  component: ChainSidebar,
  parameters: { nextjs: { appDirectory: true }, layout: 'centered', msw: { handlers: chainHandlers() } },
  decorators: [withContextSidebar, withSignedIn, withZephyrexApi],
  args: { chainId: CHAIN_ID },
};
export default meta;

type Story = StoryObj<typeof ChainSidebar>;

export const DailyDigest: Story = {};
