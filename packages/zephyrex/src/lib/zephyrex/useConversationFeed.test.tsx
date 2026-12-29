// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ZephyrexClient } from './client';
import { useRead } from './hooks';
import { type ConversationFrame, useConversationFeed } from './useConversationFeed';
import { type FakeEventSource, fakeEventSource } from '@/testing/fakeEventSource';
import { type Call, notFound, recordingFetch } from '@/testing/msw';
import { TestWrapper } from '@/testing/TestWrapper';

const CONVERSATION = 'c1';
const MESSAGE = '/v1/message';
const OWN_LIST = '/v1/message?conversation_id=c1';
const OTHER_LIST = '/v1/message?conversation_id=c2';
const ONE_MESSAGE = '/v1/message/m1';
const THREAD = '/v1/message/p1/thread';
const OWN_CONVERSATION = '/v1/conversation/c1';
const PARTICIPANTS = '/v1/conversation/c1/user';
const OTHER_CONVERSATION = '/v1/conversation/c2';
const SHARED_STATUS = '/v1/conversation/share/in/c1';
const SHARES = '/v1/conversation/share';
const SHARES_LIST = '/v1/conversation/share?conversation_id=c1';
const REPLYING = '/v1/invocation-instance/replying/c1';

let fake: FakeEventSource;
let calls: Call[];

/** How many times `path` (with its query) was read. */
const readsOf = (path: string): number =>
  calls.filter(({ url }) => {
    const sent = new URL(url);
    return `${sent.pathname}${sent.search}` === path;
  }).length;

const read = async (client: ZephyrexClient, path: string, params?: Record<string, string>) => client.get(path, params);

/** Each read's count since the reads loaded. */
const counts = (): Record<string, number> =>
  Object.fromEntries(
    [OWN_LIST, OTHER_LIST, ONE_MESSAGE, THREAD, OWN_CONVERSATION, PARTICIPANTS, OTHER_CONVERSATION].map((path) => [
      path,
      readsOf(path) - 1,
    ]),
  );

/** The feed for c1, beside reads of each kind it may make stale, all loaded once. */
async function feedWithReads(onFrame?: (frame: ConversationFrame) => void) {
  const hook = renderHook(
    () => {
      const feed = useConversationFeed(CONVERSATION, onFrame === undefined ? {} : { onFrame });
      useRead(MESSAGE, read, { params: { conversation_id: 'c1' } });
      useRead(MESSAGE, read, { params: { conversation_id: 'c2' } });
      useRead(ONE_MESSAGE, read);
      useRead(THREAD, read);
      useRead(OWN_CONVERSATION, read);
      useRead(PARTICIPANTS, read);
      useRead(OTHER_CONVERSATION, read);
      useRead(SHARED_STATUS, read);
      useRead(SHARES, read, { params: { conversation_id: 'c1' } });
      useRead(REPLYING, read);
      return feed;
    },
    { wrapper: TestWrapper },
  );
  await waitFor(() => {
    expect(Object.values(counts()).every((extra) => extra === 0)).toBe(true);
    expect([readsOf(SHARED_STATUS), readsOf(SHARES_LIST), readsOf(REPLYING)]).toEqual([1, 1, 1]);
  });
  return hook;
}

function serve(conversation: () => Response = () => HttpResponse.json({ conversation: { id: CONVERSATION } })): void {
  const recording = recordingFetch([http.get(`*${OWN_CONVERSATION}`, conversation)]);
  calls = recording.calls;
  vi.stubGlobal('fetch', vi.fn(recording.fetch));
}

describe('useConversationFeed', () => {
  beforeEach(() => {
    fake = fakeEventSource();
    vi.stubGlobal('EventSource', fake.EventSource);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the events; a message frame asks again for that message, the threads and its lists', async () => {
    serve();
    const { result } = await feedWithReads();
    expect(fake.latest().url).toBe('http://localhost:1996/v1/conversation/c1/events');
    act(() => fake.latest().frame({ type: 'message.created', id: 'm1' }));
    await waitFor(() => {
      expect(counts()).toEqual({
        [OWN_LIST]: 1,
        [OTHER_LIST]: 0,
        [ONE_MESSAGE]: 1,
        [THREAD]: 1,
        [OWN_CONVERSATION]: 0,
        [PARTICIPANTS]: 0,
        [OTHER_CONVERSATION]: 0,
      });
    });
    expect(result.current.ended).toBe(false);
  });

  it('asks again for the conversation’s own reads when a participant is removed', async () => {
    serve();
    await feedWithReads();
    act(() => fake.latest().frame({ type: 'participant.removed', id: 'cu-9' }));
    await waitFor(() => {
      expect(counts()).toMatchObject({ [OWN_CONVERSATION]: 1, [PARTICIPANTS]: 1, [OTHER_CONVERSATION]: 0, [OWN_LIST]: 0 });
    });
  });

  it('asks again who is replying, and the messages, when a reply starts or ends', async () => {
    serve();
    await feedWithReads();
    // The frame's id is the message answered; a reply may end without one, so the lists are asked again.
    act(() => fake.latest().frame({ type: 'reply.ended', id: 'm1' }));
    await waitFor(() => {
      expect(readsOf(REPLYING)).toBe(2);
    });
    await waitFor(() => {
      expect(counts()).toMatchObject({ [OWN_LIST]: 1, [OWN_CONVERSATION]: 0, [OTHER_LIST]: 0 });
    });
  });

  it('asks again whether the conversation is shared, and for the shares, on a share frame and on each open', async () => {
    serve();
    await feedWithReads();
    expect([readsOf(SHARED_STATUS), readsOf(SHARES_LIST)]).toEqual([1, 1]);
    // A share frame's id is the conversation's.
    act(() => fake.latest().frame({ type: 'share.created', id: CONVERSATION }));
    await waitFor(() => {
      expect([readsOf(SHARED_STATUS), readsOf(SHARES_LIST)]).toEqual([2, 2]);
    });
    expect(counts()).toMatchObject({ [OWN_CONVERSATION]: 0, [OWN_LIST]: 0 });
    act(() => fake.latest().open());
    await waitFor(() => {
      expect([readsOf(SHARED_STATUS), readsOf(SHARES_LIST)]).toEqual([3, 3]);
    });
  });

  it('asks again for everything of the conversation on each open, as nothing missed is replayed', async () => {
    serve();
    await feedWithReads();
    act(() => fake.latest().open());
    await waitFor(() => {
      expect(counts()).toEqual({
        [OWN_LIST]: 1,
        [OTHER_LIST]: 0,
        [ONE_MESSAGE]: 0,
        [THREAD]: 1,
        [OWN_CONVERSATION]: 1,
        [PARTICIPANTS]: 1,
        [OTHER_CONVERSATION]: 0,
      });
    });
  });

  it('hands every frame on, an extension’s own types included', async () => {
    serve();
    const onFrame = vi.fn();
    await feedWithReads(onFrame);
    act(() => {
      fake.latest().frame({ type: 'poll.closed', id: 'p9' });
      fake.latest().frame({ unexpected: true });
    });
    expect(onFrame.mock.calls).toEqual([[{ type: 'poll.closed', id: 'p9' }]]);
  });

  it('ends on a conversation.deleted frame for this conversation', async () => {
    serve();
    const { result } = await feedWithReads();
    act(() => fake.latest().frame({ type: 'conversation.deleted', id: CONVERSATION }));
    expect(result.current).toEqual({ status: 'ended', ended: true });
    await waitFor(() => {
      expect(counts()[OWN_CONVERSATION]).toBe(1);
    });
  });

  it('ends when the stream is refused and the conversation answers 404: deleted, or the user removed', async () => {
    serve(notFound);
    const { result } = await feedWithReads();
    act(() => fake.latest().refuse());
    await waitFor(() => {
      expect(result.current.ended).toBe(true);
    });
    expect(fake.opened).toHaveLength(1);
  });

  it('waits and opens again when refused while the conversation is still there (over the limit)', async () => {
    serve();
    const { result } = await feedWithReads();
    act(() => fake.latest().refuse());
    await waitFor(() => {
      expect(result.current.status).toBe('retrying');
    });
    expect(result.current.ended).toBe(false);
  });

  it('opens nothing with no conversation', () => {
    serve();
    const { result } = renderHook(() => useConversationFeed(null), { wrapper: TestWrapper });
    expect(result.current).toEqual({ status: 'off', ended: false });
    expect(fake.opened).toHaveLength(0);
  });
});
