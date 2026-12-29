// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ADA, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { ShareConversation, ShareNotice } from './Sharing';
import { renderConversations } from './testing.mocks';

const SHARED = /shared by link since/;

describe('ShareConversation', () => {
  it('makes a link the owner copies once, lists it, tells everyone it is live, and ends it', async () => {
    const store = conversationsFixture();
    const user = userEvent.setup();
    const view = renderConversations(
      <>
        <ShareNotice conversationId={PLANS_ID} />
        <ShareConversation conversationId={PLANS_ID} />
      </>,
      store,
    );
    expect(await view.findByText(/Anyone with a link can read this conversation/)).toBeInTheDocument();
    expect(view.queryByText(SHARED)).toBeNull();

    await user.click(view.getByRole('radio', { name: 'Until I end it' }));
    await user.click(view.getByRole('button', { name: 'Make a link' }));
    const link = await view.findByLabelText(/The new link/);
    // The token goes after #, never in the path or query.
    expect(link).toHaveValue(`${window.location.origin}/shared/conversation#token-2`);
    expect(store.shares).toMatchObject([{ conversation_id: PLANS_ID, expires_at: null }]);
    const live = await view.findByRole('list', { name: 'Live links' });
    expect(within(live).getByText(/no end; it lasts until you end it/)).toBeInTheDocument();
    expect(await view.findByText(SHARED)).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Make a new link' })).toBeInTheDocument();

    await user.click(within(live).getByRole('button', { name: 'End this link' }));
    await vi.waitFor(() => {
      expect(view.queryByRole('list', { name: 'Live links' })).toBeNull();
    });
    expect(store.shares).toEqual([]);
    await vi.waitFor(() => {
      expect(view.queryByText(SHARED)).toBeNull();
    });
  });

  it('leaves the end to the server’s default unless the owner picks one', async () => {
    const store = conversationsFixture();
    const user = userEvent.setup();
    const view = renderConversations(<ShareConversation conversationId={PLANS_ID} />, store);
    await user.click(await view.findByRole('button', { name: 'Make a link' }));
    await view.findByLabelText(/The new link/);
    const ends = Date.parse(store.shares[0]?.expires_at ?? '');
    const days = (ends - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
  });
});

describe('ShareNotice', () => {
  it('tells someone who is not the owner that the conversation is shared', async () => {
    const store = conversationsFixture();
    // Ada owns it; the viewer is only seated in it.
    store.conversations = store.conversations.map((row) => (row.id === PLANS_ID ? { ...row, user_id: ADA.id } : row));
    store.shares.push({
      id: 'share-9',
      conversation_id: PLANS_ID,
      expires_at: null,
      created_at: '2026-12-29T09:00:00',
      updated_at: null,
      token: 'secret',
    });
    const view = renderConversations(<ShareNotice conversationId={PLANS_ID} />, store);
    expect(await view.findByRole('status')).toHaveTextContent(SHARED);
  });
});
