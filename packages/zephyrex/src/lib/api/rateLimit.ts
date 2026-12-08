// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How both API clients (ZephyrexClient and ApiClient) meet a 429. A read is never retried here: it
 * fails at once, carrying the wait the server named, and the page's LoadProblem tries again once
 * that wait has passed, the one retry there is and the one the user sees. A write is sent once more
 * when the server asks for 2 s or less: a 429 means the server did nothing, so sending it again is
 * safe even for a POST. A longer wait fails it at once, for the rate-limit banner to show.
 */

const MS_PER_SECOND = 1000;
const TOO_MANY_REQUESTS = 429;
/** The longest Retry-After a write waits out by itself; past it the write fails, and the banner shows the wait. */
export const SHORT_RATE_LIMIT_MS = 2000;
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Retry-After as milliseconds (delta-seconds or an HTTP date); undefined when absent or unreadable. */
export function readRetryAfter(res: Response): number | undefined {
  const header = res.headers.get('Retry-After');
  if (header === null || header.trim() === '') {
    return undefined;
  }
  const seconds = Number(header);
  if (!Number.isNaN(seconds)) {
    return Math.max(0, seconds * MS_PER_SECOND);
  }
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** Wait `ms`, or until `signal` aborts, which rejects with its reason (the AbortError). */
const sleep = async (ms: number, signal?: AbortSignal | null): Promise<void> =>
  new Promise((resolve, reject) => {
    const done = new AbortController();
    const timer = setTimeout(() => {
      done.abort();
      resolve();
    }, ms);
    // Taken off the caller's signal when the wait ends, so a long-lived signal gathers no listeners.
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true, signal: done.signal },
    );
  });

/**
 * Sends a request with `send`, and a write once more after a 429 whose Retry-After is 2 s or less.
 * Returns the last answer, a 429 included: the caller turns that into its own error.
 */
export async function sendWithShortRateLimitRetry(
  method: string,
  send: () => Promise<Response>,
  signal?: AbortSignal | null,
): Promise<Response> {
  signal?.throwIfAborted();
  const res = await send();
  if (res.status !== TOO_MANY_REQUESTS || SAFE_METHODS.has(method.toUpperCase())) {
    return res;
  }
  const wait = readRetryAfter(res);
  if (wait === undefined || wait > SHORT_RATE_LIMIT_MS) {
    return res;
  }
  await sleep(wait, signal);
  return send();
}
