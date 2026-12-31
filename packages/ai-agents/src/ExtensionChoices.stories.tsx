// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { ExtensionChoices } from './ExtensionChoices';
import { rulesFixture, rulesHandlers } from './extensionRules.mocks';

const meta: Meta<typeof ExtensionChoices> = {
  title: 'ai-agents/ExtensionChoices',
  component: ExtensionChoices,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: rulesHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof ExtensionChoices>;

/** Email switched off by the user; web search ruled off by one team and email on by another. */
export const SomeSwitchedOff: Story = {};

/** Nothing chosen and nothing ruled: every extension on. */
export const AllOn: Story = {
  parameters: { msw: { handlers: rulesHandlers({ ...rulesFixture(), rules: [], choices: [] }) } },
};
