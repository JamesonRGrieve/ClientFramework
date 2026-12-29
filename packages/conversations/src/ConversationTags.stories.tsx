// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { ConversationTags } from './ConversationTags';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';

/** The fixture with two tags on the plans, one put there by an agent. */
function tagged(): ReturnType<typeof conversationsFixture> {
  const store = conversationsFixture();
  store.labels.push({ id: 'label-engines', name: 'engines' }, { id: 'label-urgent', name: 'urgent' });
  store.labelLinks.push(
    { id: 'link-1', label_id: 'label-engines', target_type: 'conversation', target_id: PLANS_ID, agent_id: null },
    { id: 'link-2', label_id: 'label-urgent', target_type: 'conversation', target_id: PLANS_ID, agent_id: 'agent-1' },
  );
  return store;
}

const meta: Meta<typeof ConversationTags> = {
  title: 'conversations/ConversationTags',
  component: ConversationTags,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { conversationId: PLANS_ID },
};
export default meta;

type Story = StoryObj<typeof ConversationTags>;

export const Tagged: Story = { parameters: { msw: { handlers: conversationHandlers(tagged()) } } };

export const NoTags: Story = { parameters: { msw: { handlers: conversationHandlers() } } };
