// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError as RestApiError } from '../api/errors';
import { ApiError, RateLimitError } from './client';
import { RETRY_INTERVAL_MS, retryIntervalFor, useRetryCountdown } from './useRetryCountdown';

const SECOND = 1000;
const LONG_WAIT_MS = 30_000;
const HTTP_SERVER_ERROR = 500;
const HTTP_TOO_MANY = 429;

describe('useRetryCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down 10 s, tries, and starts again when the try fails', async () => {
    const retry = vi.fn(async () => Promise.reject(new Error('still down')));
    const { result } = renderHook(() => useRetryCountdown(retry));
    expect([result.current.secondsLeft, result.current.totalSeconds]).toEqual([10, 10]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * SECOND);
    });
    expect(result.current.secondsLeft).toBe(7);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_INTERVAL_MS - 3 * SECOND);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(retry).toHaveBeenCalledOnce();
    expect([result.current.retrying, result.current.secondsLeft]).toEqual([false, 10]);
  });

  it('tries at once on demand, and not at all while disabled', async () => {
    const retry = vi.fn(async () => Promise.resolve());
    const { result, rerender } = renderHook(({ enabled }) => useRetryCountdown(retry, { enabled }), {
      initialProps: { enabled: false },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_INTERVAL_MS * 2);
    });
    expect(retry).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await act(async () => {
      result.current.retryNow();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(retry).toHaveBeenCalledOnce();
  });

  it('restarts the count at the new length when the interval changes: a 500, then a 429 asking for 30 s', async () => {
    const retry = vi.fn(async () => Promise.reject(new Error('still down')));
    const serverError: Error = new ApiError(HTTP_SERVER_ERROR, 'boom');
    const { result, rerender } = renderHook(
      ({ error }: { error: Error }) => useRetryCountdown(retry, { intervalMs: retryIntervalFor(error) }),
      { initialProps: { error: serverError } },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * SECOND);
    });
    expect([result.current.secondsLeft, result.current.totalSeconds]).toEqual([6, 10]);
    rerender({ error: new RateLimitError(LONG_WAIT_MS, 'slow down') });
    expect([result.current.secondsLeft, result.current.totalSeconds]).toEqual([30, 30]);
    // Not at the old count's end (6 s on), nor before the new one's.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LONG_WAIT_MS - SECOND);
    });
    expect(retry).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SECOND);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(retry).toHaveBeenCalledOnce();
    expect(result.current.secondsLeft).toBe(30);
  });
});

describe('retryIntervalFor', () => {
  it('is 10 s, or the Retry-After a 429 asks for when that is longer, from either client', () => {
    expect(retryIntervalFor(undefined)).toBe(RETRY_INTERVAL_MS);
    expect(retryIntervalFor(new ApiError(HTTP_SERVER_ERROR, 'boom'))).toBe(RETRY_INTERVAL_MS);
    expect(retryIntervalFor(new RateLimitError(SECOND, 'slow down'))).toBe(RETRY_INTERVAL_MS);
    expect(retryIntervalFor(new RateLimitError(LONG_WAIT_MS, 'slow down'))).toBe(LONG_WAIT_MS);
    expect(
      retryIntervalFor(new RestApiError({ status: HTTP_TOO_MANY, detail: 'slow down', retryAfter: LONG_WAIT_MS / SECOND })),
    ).toBe(LONG_WAIT_MS);
  });
});
