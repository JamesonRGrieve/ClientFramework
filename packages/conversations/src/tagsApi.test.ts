// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { testConfig, withSession } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import { conversationHandlers, conversationsFixture, PLANS_ID } from './conversations.mocks';
import { labelName, tagConversation, untagConversation } from './tagsApi';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });

describe('the tags API', () => {
  let signOut: () => void = () => undefined;
  let store = conversationsFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    signOut = withSession();
    store = conversationsFixture();
    const recorded = recordingFetch(conversationHandlers(store));
    calls = recorded.calls;
    vi.stubGlobal('fetch', vi.fn(recorded.fetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    signOut();
  });

  it('names a label as the server keeps it: lowercase words joined by hyphens', () => {
    expect(labelName('  Next Steps!! for Q1 ')).toBe('next-steps-for-q1');
    expect(labelName('Café plans')).toBe('café-plans');
    expect(labelName(' -- ')).toBe('');
  });

  it('makes a label only for a new name, links it with an empty body, and unlinks held to the link', async () => {
    const made = await tagConversation(client, PLANS_ID, 'Engines', []);
    await tagConversation(client, PLANS_ID, 'engines', [made]);
    const link = rowOf(store.labelLinks, 'link-1');
    await untagConversation(client, link);
    expect(writesOf(calls)).toEqual([
      ['POST', '/v1/labels', '{"label":{"name":"engines"}}', null],
      ['POST', `/v1/labels/${made.id}/attach/conversation/${PLANS_ID}`, '{}', null],
      ['POST', `/v1/labels/${made.id}/attach/conversation/${PLANS_ID}`, '{}', null],
      ['DELETE', `/v1/labels/${made.id}/attach/conversation/${PLANS_ID}`, undefined, `"${link.created_at ?? ''}"`],
    ]);
    expect(store.labelLinks).toEqual([]);
  });
});
