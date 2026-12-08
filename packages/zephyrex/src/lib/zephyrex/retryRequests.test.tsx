// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How many times a failed read is asked again over two minutes of a page left open, and how often a
 * rate-limited write is sent. Each read page is the pattern the shell uses: a shared data hook, and
 * LoadProblem with `onRetry` set to its `mutate` when the read fails. One page reads through
 * ZephyrexClient (useTeams), one through ApiClient (useFailedServices, which also refreshes every
 * 15 s); each write goes once through each client. Clocks are fake and the jitter is pinned, so a
 * count is the same every run.
 *
 * The one retry is LoadProblem's countdown: 10 s, or the server's Retry-After when longer, and none
 * for a lasting 4xx. Neither SWR nor a client retries a read; a write is sent once more only after a
 * Retry-After of 2 s or less. Both clients give the same counts. Before this rule (baseline, the
 * same two minutes): a 403 was asked 4 times, a 500 or a lost network 41 (SWR's retry chains piled up
 * beside the countdown), a 429 up to 71 through ZephyrexClient, and ApiClient ignored Retry-After.
 */
import { act, render } from '@testing-library/react';
import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadProblem } from '../../components/ui/load-problem';
import { useFailedServices } from '../../hooks/api/useAdmin';
import { getApiClient } from '../api/client';
import { useClient, useTeams } from './hooks';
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
const TEAM_PATH = '/v1/team';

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

/** Creates a team through `send` (stable, so once), and says how it went. */
function useCreateOnce(send: () => Promise<unknown>): string {
  const [outcome, setOutcome] = useState('Saving…');
  useEffect(() => {
    const create = async (): Promise<void> => {
      try {
        await send();
        setOutcome('Saved');
      } catch (error) {
        setOutcome(error instanceof Error ? error.message : 'Failed');
      }
    };
    void create();
  }, [send]);
  return outcome;
}

function ZephyrexWritePage(): ReactElement {
  const client = useClient();
  const create = useCallback(async () => client.post(TEAM_PATH, { name: 'Alpha' }), [client]);
  return <p>{useCreateOnce(create)}</p>;
}

const createThroughApiClient = async (): Promise<unknown> => getApiClient().post(TEAM_PATH, { name: 'Alpha' });

function ApiWritePage(): ReactElement {
  return <p>{useCreateOnce(createThroughApiClient)}</p>;
}

/** The two clients, each through the hook a shell page reads it with, and a write through each. */
const CLIENTS = [
  { client: 'ZephyrexClient', Page: TeamsPage, path: TEAM_PATH, WritePage: ZephyrexWritePage },
  { client: 'ApiClient', Page: ServicesPage, path: '/admin/services', WritePage: ApiWritePage },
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
const limitedFor = (seconds: number): Failure => answering(HTTP_TOO_MANY, { 'Retry-After': String(seconds) });

/** Every 10 s across the window, from the first request: the countdown's schedule. */
const EVERY_TEN_SECONDS = Array.from({ length: 13 }, (_, index) => index * 10);

/** Each failure, and the second each read of it is sent (both clients alike). */
const READ_FAILURES: readonly { name: string; fail: Failure; at: readonly number[] }[] = [
  // A lasting refusal is asked once: nothing tries it again by itself.
  { name: '403 lasting', fail: answering(HTTP_FORBIDDEN), at: [0] },
  { name: '500 transient', fail: answering(HTTP_SERVER_ERROR), at: EVERY_TEN_SECONDS },
  { name: 'network error', fail: unreachable, at: EVERY_TEN_SECONDS },
  // A wait shorter than 10 s leaves the countdown at 10 s.
  { name: '429, Retry-After 1', fail: limitedFor(1), at: EVERY_TEN_SECONDS },
  // A longer one is honoured: nothing asks again for 30 s after each answer.
  { name: '429, Retry-After 30', fail: limitedFor(30), at: [0, 30, 60, 90, 120] },
];

/** Each rate-limited write, and the second each send of it goes. */
const WRITE_FAILURES: readonly { name: string; fail: Failure; at: readonly number[] }[] = [
  // Waited out once, then the 429 that stands fails it, for the banner to show.
  { name: 'write 429, Retry-After 1', fail: limitedFor(1), at: [0, 1] },
  // Too long to wait out unseen: it fails at once.
  { name: 'write 429, Retry-After 5', fail: limitedFor(5), at: [0] },
];

/** Every request counted, by when it was sent (ms into the window). */
let sent: number[];
let started: number;

const leftOpen = async (
  Page: () => ReactElement,
  counts: (path: string, method: string) => boolean,
  fail: Failure,
): Promise<number[]> => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string, init?: RequestInit) => {
      if (counts(String(input).replace(SERVER, '').split('?')[0] ?? '', init?.method ?? 'GET')) {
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

/** When each request went, in whole seconds into the window; printed with the count. */
const measured = (scenario: string, times: number[]): number[] => {
  const seconds = times.map((ms) => Math.round(ms / TICK_MS));
  console.warn(`[retry-requests] ${scenario}: ${String(times.length)} requests in 120 s (at s: ${seconds.join(',')})`);
  return seconds;
};

describe.each(CLIENTS)('$client, a page left open for two minutes', ({ client, Page, path, WritePage }) => {
  beforeEach(() => {
    sent = [];
    vi.useFakeTimers({ shouldAdvanceTime: false });
    // Any jitter is pinned, so the schedule is the same every run.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(READ_FAILURES)('a failed read, $name', async ({ name, fail, at }) => {
    const reads = (asked: string, method: string): boolean => asked === path && method === 'GET';
    expect(measured(`${client} ${name}`, await leftOpen(Page, reads, fail))).toEqual(at);
  });

  it.each(WRITE_FAILURES)('a $name', async ({ name, fail, at }) => {
    const writes = (asked: string, method: string): boolean => asked === TEAM_PATH && method === 'POST';
    expect(measured(`${client} ${name}`, await leftOpen(WritePage, writes, fail))).toEqual(at);
  });
});
