// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type EventFrame,
  type EventStreamOptions,
  type EventStreamStatus,
  type FrameHandler,
  type RefusalVerdict,
  STREAM_RETRY_MS,
  useEventStream,
} from './useEventStream';
import { type FakeEventSource, fakeEventSource } from '@/testing/fakeEventSource';
import { fetchFrom } from '@/testing/msw';
import { withoutSession } from '@/testing/session';
import { TestWrapper } from '@/testing/TestWrapper';

const PATH = '/v1/feed/f1/events';
const STREAM_URL = 'http://localhost:1996/v1/feed/f1/events?client_id=c1';
const PARAMS = { client_id: 'c1' };

/** Enough microtask turns for a refusal check and its verdict to settle. */
const MICROTASK_TURNS = 10;

let fake: FakeEventSource;

/** Follows the stream at PATH with `options`, recording every frame handed on. */
function follow(options: EventStreamOptions = {}, handler?: FrameHandler) {
  const handed: EventFrame[] = [];
  const onFrame: FrameHandler = (frame) => {
    handed.push(frame);
    return handler?.(frame);
  };
  const useFollowed = ({ path }: { path: string | null }): EventStreamStatus =>
    useEventStream(path, onFrame, { params: PARAMS, ...options });
  const initialProps: { path: string | null } = { path: PATH };
  const hook = renderHook(useFollowed, { wrapper: TestWrapper, initialProps });
  return { ...hook, handed };
}

/** Waits out `turns` microtask turns, one after another. */
const microtasks = async (turns: number): Promise<void> => {
  if (turns > 0) {
    await Promise.resolve();
    await microtasks(turns - 1);
  }
};

/** Lets a refusal's check settle. */
const settleRefusal = async (): Promise<void> => {
  await act(async () => {
    await microtasks(MICROTASK_TURNS);
  });
};

/** Moves the fake clock on by `ms`. */
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe('useEventStream', () => {
  beforeEach(() => {
    fake = fakeEventSource();
    vi.stubGlobal('EventSource', fake.EventSource);
    vi.stubGlobal('fetch', vi.fn(fetchFrom([])));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens the stream with the session cookie and hands on each JSON frame, named ones it listens for too', () => {
    const { result, handed } = follow({ events: ['vtt'] });
    const stream = fake.latest();
    expect(stream.url).toBe(STREAM_URL);
    expect(stream.withCredentials).toBe(true);
    expect(result.current).toBe('connecting');

    act(() => {
      stream.open();
      stream.frame({ type: 'message.created', id: 'm1' });
      stream.frame({ type: 'token', document_id: 'd1' }, 'vtt');
      stream.frame({ world_id: 'w1' }, 'revoked');
    });
    expect(result.current).toBe('live');
    expect(handed).toEqual([
      { event: 'message', data: { type: 'message.created', id: 'm1' } },
      { event: 'vtt', data: { type: 'token', document_id: 'd1' } },
    ]);
  });

  it('skips a frame that is not JSON, with a development warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { handed } = follow();
    act(() => {
      fake.latest().open();
      fake.latest().raw('not json');
      fake.latest().frame({ ok: true });
    });
    expect(handed).toEqual([{ event: 'message', data: { ok: true } }]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('was not JSON'));
  });

  it('asks for a refetch on every open, the first and each after a drop the browser reopens', () => {
    const onReconnect = vi.fn();
    const { result } = follow({ onReconnect });
    const stream = fake.latest();
    act(() => stream.open());
    expect(onReconnect).toHaveBeenCalledTimes(1);

    act(() => stream.drop());
    expect(result.current).toBe('connecting');
    expect(fake.opened).toHaveLength(1);

    act(() => stream.open());
    expect(result.current).toBe('live');
    expect(onReconnect).toHaveBeenCalledTimes(2);
  });

  it('waits out a refusal, doubling the wait each time in a row, and starts over once open', async () => {
    vi.useFakeTimers();
    const { result } = follow();
    act(() => fake.latest().refuse());
    await settleRefusal();
    expect(result.current).toBe('retrying');

    advance(STREAM_RETRY_MS - 1);
    expect(fake.opened).toHaveLength(1);
    advance(1);
    expect(fake.opened).toHaveLength(2);
    expect(result.current).toBe('retrying');

    act(() => fake.latest().refuse());
    await settleRefusal();
    advance(STREAM_RETRY_MS);
    expect(fake.opened).toHaveLength(2);
    advance(STREAM_RETRY_MS);
    expect(fake.opened).toHaveLength(3);

    act(() => fake.latest().open());
    expect(result.current).toBe('live');
    act(() => fake.latest().refuse());
    await settleRefusal();
    advance(STREAM_RETRY_MS);
    expect(fake.opened).toHaveLength(4);
  });

  it('ends for good when the refusal check says the stream is gone', async () => {
    vi.useFakeTimers();
    const onRefused = vi.fn(async (): Promise<RefusalVerdict> => Promise.resolve('end'));
    const { result } = follow({ onRefused });
    act(() => fake.latest().refuse());
    await settleRefusal();
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('ended');
    advance(STREAM_RETRY_MS * 100);
    expect(fake.opened).toHaveLength(1);
  });

  it('ends for good, closing the stream, when the frame handler answers end', () => {
    const { result } = follow({ events: ['revoked'] }, ({ event }) => (event === 'revoked' ? 'end' : undefined));
    const stream = fake.latest();
    act(() => {
      stream.open();
      stream.frame({ world_id: 'w1' }, 'revoked');
    });
    expect(result.current).toBe('ended');
    expect(stream.readyState).toBe(fake.EventSource.CLOSED);
  });

  it('opens nothing signed out, or with no path', () => {
    withoutSession();
    const { result } = follow();
    expect(result.current).toBe('off');
    expect(fake.opened).toHaveLength(0);
  });

  it('closes the stream when the path goes away or the component unmounts, and retries nothing after', async () => {
    vi.useFakeTimers();
    const { result, rerender, unmount } = follow();
    const first = fake.latest();
    rerender({ path: null });
    expect(result.current).toBe('off');
    expect(first.readyState).toBe(fake.EventSource.CLOSED);

    rerender({ path: PATH });
    act(() => fake.latest().refuse());
    await settleRefusal();
    unmount();
    advance(STREAM_RETRY_MS * 100);
    expect(fake.opened).toHaveLength(2);
  });
});
