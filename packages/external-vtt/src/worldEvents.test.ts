// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, type RenderHookResult, renderHook, waitFor } from '@testing-library/react';
import useSWR from 'swr';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { useClient } from 'zephyrex';
import { fakeEventSource, TestWrapper as wrapper, testConfig } from 'zephyrex/testing';
import { keyNames, useWorldEvents, type VttNotice, type WorldEvents, worldStreamPath } from './worldEvents';

const HTTP_OK = 200;
const BASE = testConfig.server.baseUrl;
const WORLD = 'solenne';
const ACTOR = `fvtt:${WORLD}:Actor.abc123`;
const OTHER_ACTOR = `fvtt:${WORLD}:Actor.zzz999`;
const ELSEWHERE = 'fvtt:another-world:Actor.abc123';

let fake: ReturnType<typeof fakeEventSource>;

type Read = Mock<() => Promise<string>>;

/** What the hook gives, beside the three reads it is rendered with. */
type Watched = WorldEvents & { actor: string | undefined; other: string | undefined; elsewhere: string | undefined };

interface Following {
  view: RenderHookResult<Watched, unknown>;
  reads: { actor: Read; other: Read; elsewhere: Read };
}

/** The hook, beside three cached reads: one naming ACTOR, one naming another actor of the world, one in another world. */
function following(options: Parameters<typeof useWorldEvents>[1] = {}): Following {
  const reads = {
    actor: vi.fn(async () => Promise.resolve('a')),
    other: vi.fn(async () => Promise.resolve('o')),
    elsewhere: vi.fn(async () => Promise.resolve('e')),
  };
  const view = renderHook(
    () => {
      const client = useClient();
      const actor = useSWR(client.url(`/v1/person/${encodeURIComponent(ACTOR)}`), reads.actor).data;
      const other = useSWR(client.url('/v1/person', { id: OTHER_ACTOR }), reads.other).data;
      const elsewhere = useSWR(client.url(`/v1/person/${ELSEWHERE}`), reads.elsewhere).data;
      return { ...useWorldEvents(WORLD, options), actor, other, elsewhere };
    },
    { wrapper },
  );
  return { view, reads };
}

const settled = async (view: ReturnType<typeof following>['view']): Promise<void> => {
  await waitFor(() => {
    expect(view.result.current.elsewhere).toBe('e');
  });
};

/** Opens the stream, and waits out the reads its first open asks again (every read of the world). */
const opened = async ({ view, reads }: ReturnType<typeof following>): Promise<void> => {
  await settled(view);
  act(() => fake.latest().open());
  await waitFor(() => {
    expect(reads.other).toHaveBeenCalledTimes(2);
    expect(reads.actor).toHaveBeenCalledTimes(2);
  });
};

const notice = (fields: Partial<VttNotice>): VttNotice => ({ type: 'actor.updated', at: '2026-12-09T04:00:00Z', ...fields });

describe('keyNames', () => {
  it('finds an id in a read’s path or query, encoded or not, and only on this API', () => {
    expect(keyNames(`${BASE}/v1/person/${encodeURIComponent(ACTOR)}`, BASE, ACTOR)).toBe(true);
    expect(keyNames(`${BASE}/v1/person?id=${encodeURIComponent(ACTOR)}`, BASE, ACTOR)).toBe(true);
    expect(keyNames(`${BASE}/v1/person/${OTHER_ACTOR}`, BASE, ACTOR)).toBe(false);
    expect(keyNames(`https://elsewhere.example/v1/person/${ACTOR}`, BASE, ACTOR)).toBe(false);
    expect(keyNames(`${BASE}/v1/person/%E0%A4%A`, BASE, ACTOR)).toBe(false);
    expect(keyNames(['tuple', ACTOR], BASE, ACTOR)).toBe(false);
  });
});

describe('useWorldEvents', () => {
  beforeEach(() => {
    fake = fakeEventSource();
    vi.stubGlobal('EventSource', fake.EventSource);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{}', { status: HTTP_OK }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the world’s stream with the session cookie, and is live once it opens', async () => {
    const { view } = following();
    await settled(view);
    const stream = fake.latest();
    expect(stream.url).toBe(`${BASE}${worldStreamPath(WORLD)}`);
    expect(stream.withCredentials).toBe(true);
    act(() => stream.open());
    expect(view.result.current.status).toBe('live');
    expect(view.result.current.revoked).toBe(false);
  });

  it('asks again the reads naming a notice’s document, and hands the notice on', async () => {
    const onNotice = vi.fn();
    const followed = following({ onNotice });
    const { reads } = followed;
    await opened(followed);
    const before = { actor: reads.actor.mock.calls.length, other: reads.other.mock.calls.length };
    act(() => fake.latest().frame(notice({ document_type: 'Actor', document_id: ACTOR }), 'vtt'));
    await waitFor(() => {
      expect(reads.actor.mock.calls.length).toBe(before.actor + 1);
    });
    expect(reads.other.mock.calls.length).toBe(before.other);
    expect(onNotice).toHaveBeenCalledWith(expect.objectContaining({ document_id: ACTOR }));
  });

  it('asks again every read of the world for a notice naming no document, and none of another world', async () => {
    const followed = following();
    const { reads } = followed;
    await opened(followed);
    const before = { other: reads.other.mock.calls.length, elsewhere: reads.elsewhere.mock.calls.length };
    act(() => fake.latest().frame(notice({ type: 'combat.turn' }), 'vtt'));
    await waitFor(() => {
      expect(reads.other.mock.calls.length).toBe(before.other + 1);
    });
    expect(reads.elsewhere.mock.calls.length).toBe(before.elsewhere);
  });

  it('reads the world again and resyncs on every (re)connect, as nothing is replayed', async () => {
    const onResync = vi.fn();
    const { view, reads } = following({ onResync });
    await settled(view);
    act(() => fake.latest().open());
    expect(onResync).toHaveBeenCalledOnce();
    const before = reads.actor.mock.calls.length;
    act(() => fake.latest().drop());
    expect(view.result.current.status).toBe('connecting');
    act(() => fake.latest().open());
    expect(onResync).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(reads.actor.mock.calls.length).toBeGreaterThan(before);
    });
  });

  it('skips a frame that isn’t a notice', async () => {
    const onNotice = vi.fn();
    const { view } = following({ onNotice });
    await settled(view);
    act(() => fake.latest().open());
    act(() => fake.latest().frame({ nothing: true }, 'vtt'));
    act(() => fake.latest().frame(notice({}), 'message'));
    expect(onNotice).not.toHaveBeenCalled();
    expect(view.result.current.status).toBe('live');
  });

  it('ends for good when the user’s access is revoked', async () => {
    const { view } = following();
    await settled(view);
    const stream = fake.latest();
    act(() => stream.open());
    act(() => stream.frame({ world_id: WORLD }, 'revoked'));
    expect(view.result.current.revoked).toBe(true);
    expect(view.result.current.status).toBe('ended');
    expect(stream.readyState).toBe(fake.EventSource.CLOSED);
    expect(fake.opened).toHaveLength(1);
  });

  it('opens nothing with no world, or when disabled', async () => {
    renderHook(() => useWorldEvents(null), { wrapper });
    renderHook(() => useWorldEvents(WORLD, { enabled: false }), { wrapper });
    await act(async () => Promise.resolve());
    expect(fake.opened).toHaveLength(0);
  });
});
