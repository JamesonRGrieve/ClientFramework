// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { testConfig, withSession } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { isLive, openShare, shareConversation, shareLink, tokenOf } from './shareApi';

const DAY_MS = 86_400_000;

const NOW = Date.parse('2026-12-29T12:00:00Z');

describe('isLive', () => {
  it('is live with no end, or an end still ahead, read as the server’s UTC time', () => {
    expect(isLive({ expires_at: null }, NOW)).toBe(true);
    expect(isLive({ expires_at: '2026-12-29T13:00:00' }, NOW)).toBe(true);
    expect(isLive({ expires_at: '2026-12-29T11:00:00' }, NOW)).toBe(false);
  });
});

describe('shareLink and tokenOf', () => {
  it('carries the token after #, and reads it back', () => {
    const link = shareLink('https://app.example.com', 'a b/c');
    expect(link).toBe('https://app.example.com/shared/conversation#a%20b%2Fc');
    expect(tokenOf(new URL(link).hash)).toBe('a b/c');
  });

  it('reads no token from an empty fragment or one that does not decode', () => {
    expect(tokenOf('')).toBeNull();
    expect(tokenOf('#')).toBeNull();
    expect(tokenOf('#%E0%A4%A')).toBeNull();
  });
});

describe('shareConversation and openShare', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves the end out for the server’s default, sends null for none, and opens what it made', async () => {
    const signOut = withSession();
    const store = conversationsFixture();
    vi.stubGlobal('fetch', vi.fn(fetchFrom(conversationHandlers(store))));
    const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
    const lasting = await shareConversation(client, PLANS_ID, undefined);
    const endless = await shareConversation(client, PLANS_ID, null);
    expect(Date.parse(lasting.expires_at ?? '') - Date.now()).toBeGreaterThan(29 * DAY_MS);
    expect(endless.expires_at).toBeNull();
    const file = await openShare(client, endless.token);
    expect(file.conversation.name).toBe('Engine plans');
    signOut();
  });
});
