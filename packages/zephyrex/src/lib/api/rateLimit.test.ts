// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readRetryAfter, sendWithShortRateLimitRetry, SHORT_RATE_LIMIT_MS } from './rateLimit';

const HTTP_OK = 200;
const HTTP_TOO_MANY = 429;
const MS = 1000;
/** Past the 2 s a write waits out by itself. */
const LONG_SECONDS = 5;

const limited = (retryAfter?: string): Response =>
  new Response('slow down', {
    status: HTTP_TOO_MANY,
    headers: retryAfter === undefined ? {} : { 'Retry-After': retryAfter },
  });
const ok = (): Response => new Response('{}', { status: HTTP_OK });

/** A sender answering each call with the next of `answers`. */
const answering = (...answers: Response[]): ReturnType<typeof vi.fn<() => Promise<Response>>> => {
  const send = vi.fn<() => Promise<Response>>();
  for (const answer of answers) {
    send.mockResolvedValueOnce(answer);
  }
  return send;
};

describe('readRetryAfter', () => {
  it('reads delta-seconds and an HTTP date, and nothing from an absent or unreadable header', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-29T12:00:00Z') });
    expect(readRetryAfter(limited('3'))).toBe(3 * MS);
    expect(readRetryAfter(limited('Tue, 29 Sep 2026 12:00:05 GMT'))).toBe(LONG_SECONDS * MS);
    expect(readRetryAfter(limited())).toBeUndefined();
    expect(readRetryAfter(limited('soon'))).toBeUndefined();
    vi.useRealTimers();
  });
});

describe('sendWithShortRateLimitRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])('never sends a %s again: the 429 goes back to the caller', async (method) => {
    const send = answering(limited('1'), ok());
    const answer = sendWithShortRateLimitRetry(method, send);
    await vi.runAllTimersAsync();
    expect((await answer).status).toBe(HTTP_TOO_MANY);
    expect(send).toHaveBeenCalledOnce();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('sends a %s once more after a Retry-After of 2 s or less', async (method) => {
    const send = answering(limited(String(SHORT_RATE_LIMIT_MS / MS)), ok());
    const answer = sendWithShortRateLimitRetry(method, send);
    await vi.advanceTimersByTimeAsync(SHORT_RATE_LIMIT_MS - 1);
    expect(send).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect((await answer).status).toBe(HTTP_OK);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('sends a write only once more, handing back a second 429', async () => {
    const send = answering(limited('1'), limited('1'), ok());
    const answer = sendWithShortRateLimitRetry('POST', send);
    await vi.runAllTimersAsync();
    expect((await answer).status).toBe(HTTP_TOO_MANY);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['longer than 2 s', String(LONG_SECONDS)],
    ['not given', undefined],
  ])('hands a write back at once when the wait is %s', async (_case, header) => {
    const send = answering(limited(header), ok());
    const answer = sendWithShortRateLimitRetry('POST', send);
    await vi.runAllTimersAsync();
    expect((await answer).status).toBe(HTTP_TOO_MANY);
    expect(send).toHaveBeenCalledOnce();
  });

  it('stops waiting once the signal aborts, rejecting with its reason and sending nothing more', async () => {
    const send = answering(limited('2'), ok());
    const cancel = new AbortController();
    const answer = sendWithShortRateLimitRetry('POST', send, cancel.signal);
    await vi.advanceTimersByTimeAsync(MS);
    // It rejects only once aborted, and this awaits it in the same turn: never unhandled.
    cancel.abort();
    await expect(answer).rejects.toHaveProperty('name', 'AbortError');
    await vi.runAllTimersAsync();
    expect(send).toHaveBeenCalledOnce();
  });

  it('sends nothing when the signal has already aborted', async () => {
    const send = answering(ok());
    const cancel = new AbortController();
    cancel.abort();
    await expect(sendWithShortRateLimitRetry('GET', send, cancel.signal)).rejects.toHaveProperty('name', 'AbortError');
    expect(send).not.toHaveBeenCalled();
  });
});
