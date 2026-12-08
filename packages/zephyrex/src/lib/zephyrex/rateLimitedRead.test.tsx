// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A read the server rate-limits, under ZephyrexApp: the wait in its Retry-After reaches the error and
 * the app-wide banner. Since the one-429 rule a read is never retried in the client, so the first
 * 429's own Retry-After is the wait; the banner shows it, and the page's LoadProblem waits it out.
 */
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RateLimitError } from './client';
import { useUser } from './hooks';
import { rateLimitDelay } from './useRateLimit';
import { ZephyrexApp } from './ZephyrexApp';
import { testConfig } from '@/testing/TestWrapper';

vi.mock('next/navigation.js', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const HTTP_TOO_MANY = 429;
const THIRTY_SECONDS_MS = 30_000;
/** Told each user-read error the page renders with, for the assertions. */
const sawError = vi.fn<(error: Error) => void>();

function AccountPage(): ReactElement {
  const { error } = useUser();
  if (error !== undefined) {
    sawError(error);
  }
  return <p>{error === undefined ? 'Loading…' : 'Failed'}</p>;
}

/** Answers the user read 429 with `retryAfter`, counting each time it is asked; anything else, {}. */
function limitingUserRead(retryAfter: string): { asked: number } {
  const count = { asked: 0 };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string) => {
      if (new URL(String(input), 'http://test').pathname.endsWith('/v1/user')) {
        count.asked += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ detail: 'Slow down' }), {
            status: HTTP_TOO_MANY,
            headers: { 'Content-Type': 'application/json', 'Retry-After': retryAfter },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
    }),
  );
  return count;
}

describe('a rate-limited read under ZephyrexApp', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sawError.mockClear();
  });

  it('carries Retry-After 30 as 30000 ms, and puts up the rate-limit banner for it', async () => {
    const count = limitingUserRead('30');
    render(
      <ZephyrexApp config={testConfig}>
        <AccountPage />
      </ZephyrexApp>,
    );
    expect(await screen.findByText(/Too many requests\. Retrying in 30s/)).toBeInTheDocument();
    await waitFor(() => {
      expect(sawError.mock.lastCall?.[0]).toBeInstanceOf(RateLimitError);
    });
    const error = sawError.mock.lastCall?.[0];
    expect(error instanceof RateLimitError ? error.retryAfterMs : null).toBe(THIRTY_SECONDS_MS);
    expect(error === undefined ? null : rateLimitDelay(error)).toBe(THIRTY_SECONDS_MS);
    // A person reads seconds, never milliseconds.
    expect(error?.message).toBe('The server is busy. Try again in 30 seconds.');
    // The first 429 stands: the client asked once, and waits for the page to ask again.
    expect(count.asked).toBe(1);
  });

  it('leaves no banner for a Retry-After of 0, which asks for no wait', async () => {
    limitingUserRead('0');
    render(
      <ZephyrexApp config={testConfig}>
        <AccountPage />
      </ZephyrexApp>,
    );
    await waitFor(() => {
      expect(sawError.mock.lastCall?.[0]).toBeInstanceOf(RateLimitError);
    });
    const error = sawError.mock.lastCall?.[0];
    expect(error instanceof RateLimitError ? error.retryAfterMs : null).toBe(0);
    // A wait of 0 has passed as soon as it is counted: any banner it raised is gone at the next tick.
    await waitFor(() => {
      expect(screen.queryByText(/Too many requests/)).toBeNull();
    });
  });
});
