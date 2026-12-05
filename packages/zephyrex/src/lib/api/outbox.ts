// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ApiClient } from './client';
import type { OperationTracking } from './types';

const POLL_INTERVAL_MS = 750;
const POLL_BACKOFF_FACTOR = 1.4;
const POLL_MAX_INTERVAL_MS = 5_000;
const DEFAULT_TIMEOUT_MS = 60_000;

export interface PollOptions {
  intervalMs?: number;
  maxIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onUpdate?: (state: OperationTracking) => void;
}

const sleep = async (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    // Aborted when the wait ends, which takes the abort listener off the caller's signal.
    const waited = new AbortController();
    const timer = setTimeout(() => {
      waited.abort();
      resolve();
    }, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('aborted', 'AbortError'));
      },
      { once: true, signal: waited.signal },
    );
  });

/**
 * Polls /v1/outbox/{tracking_id} until terminal (`complete` or `dlq`), or until the timeout, which
 * answers the last state read. Mirrors EP_Outbox.create_outbox_router on the server.
 */
export async function pollTracking(
  client: ApiClient,
  trackingId: string,
  options: PollOptions = {},
): Promise<OperationTracking> {
  const start = Date.now();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxInterval = options.maxIntervalMs ?? POLL_MAX_INTERVAL_MS;
  const request = options.signal === undefined ? {} : { signal: options.signal };

  // Each poll waits for the one before it, so it reads as a chain: one request at a time.
  const poll = async (interval: number): Promise<OperationTracking> => {
    const { data: state } = await client.get<OperationTracking>(`/v1/outbox/${encodeURIComponent(trackingId)}`, request);
    options.onUpdate?.(state);
    if (state.state === 'complete' || state.state === 'dlq' || Date.now() - start >= timeoutMs) {
      return state;
    }
    await sleep(Math.min(interval, maxInterval), options.signal);
    return poll(Math.min(interval * POLL_BACKOFF_FACTOR, maxInterval));
  };
  return poll(options.intervalMs ?? POLL_INTERVAL_MS);
}
