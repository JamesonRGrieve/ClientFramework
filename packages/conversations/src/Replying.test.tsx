// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { type ConversationStore, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { Replying } from './Replying';
import { renderConversations } from './testing.mocks';

const reply = (agent: string, message: string): ConversationStore['replying'][number] => ({
  conversation_id: PLANS_ID,
  agent_id: agent,
  message_id: message,
  since: '2026-12-29T19:00:00',
});

describe('Replying', () => {
  it('says an agent is writing while one is, and how many when there are more', async () => {
    const store = conversationsFixture();
    store.replying.push(reply('agent-1', 'm1'));
    const one = renderConversations(<Replying conversationId={PLANS_ID} />, store);
    expect(await one.findByText('An agent is writing a reply…')).toBeInTheDocument();
    one.unmount();
    store.replying.push(reply('agent-2', 'm1'), reply('agent-2', 'm2'));
    const many = renderConversations(<Replying conversationId={PLANS_ID} />, store);
    expect(await many.findByText('2 agents are writing replies…')).toBeInTheDocument();
  });

  it('stays in the page, empty, while nobody is writing, so a screen reader hears it change', async () => {
    const view = renderConversations(<Replying conversationId={PLANS_ID} />);
    const status = await view.findByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toBeEmptyDOMElement();
  });
});
