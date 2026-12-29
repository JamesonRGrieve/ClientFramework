// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withZephyrexApi } from 'zephyrex/testing';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { SharedConversationPage } from './SharedConversationPage';

const TOKEN = 'story-token';

/** Opens the page at a share link: the token after #, as the link carries it. */
const atLink =
  (hash: string): (() => void) =>
  () => {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
  };

const store = conversationsFixture();
store.shares.push({
  id: 'share-9',
  conversation_id: PLANS_ID,
  expires_at: null,
  created_at: '2026-12-29T09:00:00',
  updated_at: null,
  token: TOKEN,
});

const meta: Meta<typeof SharedConversationPage> = {
  title: 'conversations/SharedConversationPage',
  component: SharedConversationPage,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen', msw: { handlers: conversationHandlers(store) } },
  decorators: [withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof SharedConversationPage>;

export const Shared: Story = { beforeEach: atLink(`#${TOKEN}`) };

export const Ended: Story = { beforeEach: atLink('#an-ended-link') };

export const NoToken: Story = { beforeEach: atLink('') };
