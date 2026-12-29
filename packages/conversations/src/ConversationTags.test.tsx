// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConversationTags } from './ConversationTags';
import { conversationsFixture, PLANS_ID } from './conversations.mocks';
import { renderConversations } from './testing.mocks';

describe('ConversationTags', () => {
  it('adds a tag by name, reusing a label of that name, and takes it off again', async () => {
    const store = conversationsFixture();
    store.labels.push({ id: 'label-engines', name: 'engines', created_at: '2026-12-29T09:00:00' });
    const user = userEvent.setup();
    const view = renderConversations(<ConversationTags conversationId={PLANS_ID} />, store);
    expect(await view.findByText('No tags yet.')).toBeInTheDocument();
    const form = view.getByRole('form', { name: 'Add a tag' });
    await user.type(within(form).getByLabelText('Tag'), 'Engines');
    await user.click(within(form).getByRole('button', { name: 'Add tag' }));
    const tags = await view.findByRole('list', { name: 'Tags' });
    expect(within(tags).getByText('engines')).toBeInTheDocument();
    expect(store.labels).toHaveLength(1);
    await user.type(within(form).getByLabelText('Tag'), 'Next  Steps');
    await user.click(within(form).getByRole('button', { name: 'Add tag' }));
    expect(await within(tags).findByText('next-steps')).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Remove the tag engines' }));
    await vi.waitFor(() => {
      expect(within(tags).queryByText('engines')).not.toBeInTheDocument();
    });
    expect(store.labelLinks.map(({ label_id: id }) => id)).toEqual(['label-2']);
  });

  it('says a tag an agent put there is the agent’s, and asks for a name before adding', async () => {
    const store = conversationsFixture();
    store.labels.push({ id: 'label-urgent', name: 'urgent' });
    store.labelLinks.push({
      id: 'link-1',
      label_id: 'label-urgent',
      target_type: 'conversation',
      target_id: PLANS_ID,
      agent_id: 'agent-1',
      created_at: '2026-12-29T09:00:00',
    });
    const user = userEvent.setup();
    const view = renderConversations(<ConversationTags conversationId={PLANS_ID} />, store);
    const tags = await view.findByRole('list', { name: 'Tags' });
    expect(within(tags).getByRole('listitem')).toHaveTextContent('urgent(by an agent)');
    await user.click(view.getByRole('button', { name: 'Add tag' }));
    expect(await view.findByText('Type a tag.')).toBeInTheDocument();
  });
});
