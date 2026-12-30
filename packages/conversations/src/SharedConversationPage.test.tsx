// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it } from 'vitest';
import { conversationsFixture, ME, PLANS_ID } from './conversations.mocks';
import { SharedConversationPage } from './SharedConversationPage';
import { renderConversations } from './testing.mocks';

const at = (hash: string): void => {
  window.history.replaceState(null, '', `/shared/conversation${hash}`);
};

describe('SharedConversationPage', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows what the link shares, read-only, and takes the token out of the address', async () => {
    const store = conversationsFixture();
    store.shares.push({
      id: 'share-9',
      conversation_id: PLANS_ID,
      expires_at: null,
      created_at: '2026-12-29T09:00:00',
      updated_at: null,
      token: 'the-token',
    });
    at('#the-token');
    const view = renderConversations(<SharedConversationPage />, store);
    expect(await view.findByRole('heading', { level: 1, name: 'Engine plans' })).toBeInTheDocument();
    expect(view.getByRole('list', { name: 'Messages' })).toHaveTextContent('Then we run it.');
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/shared/conversation');
    expect(view.queryByRole('button')).toBeNull();
  });

  it('marks an author whose name only comes from a loaded file', async () => {
    const store = conversationsFixture();
    store.shares.push({
      id: 'share-10',
      conversation_id: PLANS_ID,
      expires_at: null,
      created_at: '2026-12-29T09:00:00',
      updated_at: null,
      token: 'loaded-token',
    });
    store.messages.push({
      id: 'm-loaded',
      conversation_id: PLANS_ID,
      parent_id: null,
      content: 'From the old app.',
      user_id: ME.id,
      imported_author: 'Grace Hopper',
      written_at: '2025-02-01T09:05:00',
      edited_at: null,
      created_at: '2026-12-29T10:00:00',
      updated_at: null,
    });
    at('#loaded-token');
    const view = renderConversations(<SharedConversationPage />, store);
    const messages = await view.findByRole('list', { name: 'Messages' });
    expect(messages).toHaveTextContent('Grace Hopper (imported)');
  });

  it('says a link opens nothing when it has no token, or the share is unknown or ended', async () => {
    at('');
    const empty = renderConversations(<SharedConversationPage />);
    expect(await empty.findByRole('alert')).toHaveTextContent('This link has nothing to open.');
    empty.unmount();
    at('#gone');
    const gone = renderConversations(<SharedConversationPage />);
    expect(await gone.findByRole('alert')).toHaveTextContent('Nothing is shared at this link.');
  });
});
