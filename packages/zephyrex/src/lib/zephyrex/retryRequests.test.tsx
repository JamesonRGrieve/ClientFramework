// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How many times a failed read is asked again, and by whom, over two minutes of a page left open:
 * a client's own 429 handling, SWR's error retry, a hook's refresh interval and LoadProblem's 10 s
 * countdown can each try. Each page is the pattern the shell uses: a shared data hook, and
 * LoadProblem with `onRetry` set to its `mutate` when the read fails. One page reads through
 * ZephyrexClient (useTeams), one through ApiClient (useFailedServices, which also refreshes every
 * 15 s). Clocks are fake and the jitter is pinned, so a count is the same every run. The counts are
 * printed with when each request went: they are the benchmark a retry change is measured by.
 */
import { act, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadProblem } from '../../components/ui/load-problem';
import { useFailedServices } from '../../hooks/api/useAdmin';
import { useTeams } from './hooks';
import { ZephyrexApp } from './ZephyrexApp';
import { testConfig } from '@/testing/TestWrapper';

vi.mock('next/navigation.js', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/team',
  useSearchParams: () => new URLSearchParams(),
}));

const SERVER = testConfig.server.baseUrl;
/** How long the page is left open. */
const WINDOW_MS = 120_000;
const TICK_MS = 1000;
const HTTP_FORBIDDEN = 403;
const HTTP_SERVER_ERROR = 500;
const HTTP_TOO_MANY = 429;

function TeamsPage(): ReactElement {
  const { data, error, mutate } = useTeams();
  if (error !== undefined) {
    return <LoadProblem what='your teams' error={error} onRetry={mutate} />;
  }
  return <p>{data === undefined ? 'Loading…' : 'Loaded'}</p>;
}

function ServicesPage(): ReactElement {
  const { data, mutate, ...services } = useFailedServices();
  // useApi leaves SWR's error type at its default (any): narrowed here, it is an Error or nothing.
  const error = services.error instanceof Error ? services.error : undefined;
  if (error !== undefined) {
    return <LoadProblem what='the services' error={error} onRetry={mutate} />;
  }
  return <p>{data === undefined ? 'Loading…' : 'Loaded'}</p>;
}

/** The two clients, each through the hook a shell page reads it with. */
const PAGES = [
  { client: 'ZephyrexClient', Page: TeamsPage, path: '/v1/team' },
  { client: 'ApiClient', Page: ServicesPage, path: '/admin/services' },
] as const;

type Failure = () => Promise<Response>;
const answering =
  (status: number, headers: Record<string, string> = {}): Failure =>
  async () =>
    Promise.resolve(
      new Response(JSON.stringify({ detail: `answered ${String(status)}` }), {
        status,
        headers: { 'Content-Type': 'application/json', ...headers },
      }),
    );
const unreachable: Failure = async () => Promise.reject(new TypeError('Failed to fetch'));

const FAILURES: readonly { name: string; fail: Failure }[] = [
  { name: '403 lasting', fail: answering(HTTP_FORBIDDEN) },
  { name: '500 transient', fail: answering(HTTP_SERVER_ERROR) },
  { name: 'network error', fail: unreachable },
  { name: '429, Retry-After 1', fail: answering(HTTP_TOO_MANY, { 'Retry-After': '1' }) },
  // Long enough that honouring it shows: nothing should ask again for 30 s after each answer.
  { name: '429, Retry-After 30', fail: answering(HTTP_TOO_MANY, { 'Retry-After': '30' }) },
];

/** Every request for the page's route, by when it was sent (ms into the window). */
let sent: number[];
let started: number;

const leftOpen = async (Page: () => ReactElement, path: string, fail: Failure): Promise<number[]> => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string) => {
      if (String(input).replace(SERVER, '').split('?')[0] === path) {
        sent.push(Date.now() - started);
        return fail();
      }
      return Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
    }),
  );
  started = Date.now();
  render(
    <ZephyrexApp config={testConfig}>
      <Page />
    </ZephyrexApp>,
  );
  // A second at a time, each in its own act, so React commits between ticks as a real page would
  // (one act over the whole window would hold every render to the end).
  const tick = async (left: number): Promise<void> => {
    if (left <= 0) {
      return;
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TICK_MS);
    });
    await tick(left - TICK_MS);
  };
  await tick(WINDOW_MS);
  return sent;
};

/** The count, printed with when each request went (whole seconds into the window). */
const measured = (scenario: string, times: number[]): number => {
  const seconds = times.map((ms) => String(Math.round(ms / TICK_MS))).join(',');
  console.warn(`[retry-requests] ${scenario}: ${String(times.length)} requests in 120 s (at s: ${seconds})`);
  return times.length;
};

describe.each(PAGES)('a failed read through $client, left open for two minutes', ({ client, Page, path }) => {
  beforeEach(() => {
    sent = [];
    vi.useFakeTimers({ shouldAdvanceTime: false });
    // SWR's error backoff is (random + 0.5) × 2^n × 5 s, the client's 429 jitter is random × 1 s:
    // pinned, so the schedule is the same every run.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(FAILURES)('$name', async ({ name, fail }) => {
    expect(measured(`${client} ${name}`, await leftOpen(Page, path, fail))).toBeGreaterThan(0);
  });
});
