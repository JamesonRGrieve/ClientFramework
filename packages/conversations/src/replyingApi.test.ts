// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper, withSession } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { replyingPath, useReplying } from './replyingApi';

describe('useReplying', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads who is replying, and none for a conversation the user can’t read', async () => {
    const signOut = withSession();
    const store = conversationsFixture();
    store.replying.push({ conversation_id: PLANS_ID, agent_id: 'agent-1', message_id: 'm1', since: null });
    vi.stubGlobal('fetch', vi.fn(fetchFrom(conversationHandlers(store))));
    const mine = renderHook(() => useReplying(PLANS_ID), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(mine.result.current.data).toEqual([{ agent_id: 'agent-1', message_id: 'm1', since: null }]);
    });
    const elsewhere = renderHook(() => useReplying('elsewhere'), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(elsewhere.result.current.data).toEqual([]);
    });
    signOut();
  });

  it('names the conversation in the path, encoded', () => {
    expect(replyingPath('a/b')).toBe('/v1/invocation-instance/replying/a%2Fb');
  });
});
