// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from './client';
import { pollTracking } from './outbox';
import type { OperationTracking } from './types';

const HTTP_OK = 200;
const TRACKING_ID = 'op/1';
/** The default first wait, and its growth per poll, capped at 5 s. */
const FIRST_WAIT_MS = 750;
const MAX_WAIT_MS = 5000;

type State = OperationTracking['state'];

/** A client whose outbox reads answer `states` in turn (the last repeats), recording each URL and when it went. */
function serving(states: readonly State[]): { client: ApiClient; asked: string[]; at: number[] } {
  const asked: string[] = [];
  const at: number[] = [];
  const started = Date.now();
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    asked.push(input instanceof Request ? input.url : input.toString());
    at.push(Date.now() - started);
    const state = states[Math.min(asked.length, states.length) - 1] ?? 'pending';
    const body: OperationTracking = { tracking_id: TRACKING_ID, state };
    return Promise.resolve(
      new Response(JSON.stringify(body), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } }),
    );
  });
  return { client: new ApiClient({ baseUrl: '', fetchImpl }), asked, at };
}

describe('pollTracking', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the tracking id under /v1/outbox, encoded, and answers a terminal state at once', async () => {
    const { client, asked } = serving(['complete']);
    const state = await pollTracking(client, TRACKING_ID);
    expect(state.state).toBe('complete');
    expect(asked).toEqual(['/v1/outbox/op%2F1']);
  });

  it('stops on dlq as on complete', async () => {
    const { client, asked } = serving(['dlq']);
    expect((await pollTracking(client, TRACKING_ID)).state).toBe('dlq');
    expect(asked).toHaveLength(1);
  });

  it('reads again while pending, one request at a time, telling onUpdate each state', async () => {
    const { client, asked } = serving(['pending', 'in_flight', 'complete']);
    const seen: State[] = [];
    const polling = pollTracking(client, TRACKING_ID, { onUpdate: (update) => seen.push(update.state) });
    await vi.runAllTimersAsync();
    expect((await polling).state).toBe('complete');
    expect(seen).toEqual(['pending', 'in_flight', 'complete']);
    expect(asked).toHaveLength(3);
  });

  it('waits 750 ms, then 1.4 times longer each poll, never past 5 s', async () => {
    const { client, at } = serving([...Array.from({ length: 7 }, (): State => 'pending'), 'complete']);
    const polling = pollTracking(client, TRACKING_ID);
    await vi.runAllTimersAsync();
    await polling;
    const waits = at.slice(1).map((time, index) => time - (at[index] ?? 0));
    const expected = waits.map((_, index) => Math.min(FIRST_WAIT_MS * 1.4 ** index, MAX_WAIT_MS));
    // The fake clock counts whole milliseconds, so a wait of 4033.6 ms reads as 4033 or 4034.
    const off = waits.map((wait, index) => Math.abs(wait - (expected[index] ?? 0)));
    expect(waits).toHaveLength(7);
    expect(Math.max(...off)).toBeLessThanOrEqual(1);
    expect(Math.max(...waits)).toBeLessThanOrEqual(MAX_WAIT_MS);
  });

  it('answers the last state read once the timeout has passed', async () => {
    const { client, asked } = serving(['pending']);
    const polling = pollTracking(client, TRACKING_ID, { intervalMs: 100, maxIntervalMs: 100, timeoutMs: 1000 });
    await vi.runAllTimersAsync();
    expect((await polling).state).toBe('pending');
    // Reads at 0, 100, ... 1000 ms: the one at 1000 finds the timeout passed and answers.
    expect(asked).toHaveLength(11);
  });

  it('rejects with an AbortError when aborted mid-wait, and reads no more', async () => {
    const { client, asked } = serving(['pending']);
    const controller = new AbortController();
    const polling = pollTracking(client, TRACKING_ID, { signal: controller.signal });
    const settled = polling.then(
      () => null,
      (error: Error) => error,
    );
    await vi.advanceTimersByTimeAsync(FIRST_WAIT_MS / 2);
    controller.abort();
    expect(await settled).toMatchObject({ name: 'AbortError' });
    await vi.runAllTimersAsync();
    expect(asked).toHaveLength(1);
  });
});
