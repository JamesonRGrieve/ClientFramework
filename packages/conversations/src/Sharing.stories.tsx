// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { ShareConversation } from './Sharing';

/** The fixture with one live link to the plans, made this morning and with no end. */
function shared(): ReturnType<typeof conversationsFixture> {
  const store = conversationsFixture();
  store.shares.push({
    id: 'share-9',
    conversation_id: PLANS_ID,
    expires_at: null,
    created_at: '2026-12-29T09:00:00',
    updated_at: null,
    token: 'story-token',
  });
  return store;
}

const meta: Meta<typeof ShareConversation> = {
  title: 'conversations/ShareConversation',
  component: ShareConversation,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { conversationId: PLANS_ID },
};
export default meta;

type Story = StoryObj<typeof ShareConversation>;

export const NotShared: Story = { parameters: { msw: { handlers: conversationHandlers() } } };

export const SharedByLink: Story = { parameters: { msw: { handlers: conversationHandlers(shared()) } } };
