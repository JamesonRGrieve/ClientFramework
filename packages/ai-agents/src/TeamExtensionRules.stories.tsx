// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { LAB, rulesFixture, rulesHandlers, STUDIO } from './extensionRules.mocks';
import { TeamExtensionRules } from './TeamExtensionRules';

const meta: Meta<typeof TeamExtensionRules> = {
  title: 'ai-agents/TeamExtensionRules',
  component: TeamExtensionRules,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: rulesHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { teamName: '', roles: [], assignable: [] },
};
export default meta;

type Story = StoryObj<typeof TeamExtensionRules>;

/** An admin's view: web search is off for the team, the rest up to each person. */
export const ForAnAdmin: Story = { args: { teamId: LAB, admin: true } };

/** A member's view of a team that has email on: the rules in words, nothing to change. */
export const ForAMember: Story = { args: { teamId: STUDIO, admin: false } };

/** A server that runs no extensions. */
export const NoExtensions: Story = {
  args: { teamId: LAB, admin: true },
  parameters: { msw: { handlers: rulesHandlers({ ...rulesFixture(), extensions: [] }) } },
};
