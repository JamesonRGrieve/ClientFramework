// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import useSWR from 'swr';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { z } from 'zod';
import { StaleWriteError } from './client';
import { useClient } from './hooks';
import { listsOn } from './listCache';
import { recordApi } from './recordApi';
import { useList } from './useList';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';
import { withSession } from '@/testing/session';

// These hooks read what a session protects: a signed-out page asks nothing (signedOut.test).
let signOut: () => void = () => undefined;
beforeEach(() => {
  signOut = withSession();
});
afterEach(() => {
  signOut();
});

const BASE = testConfig.server.baseUrl;
const ENDPOINT = '/v1/chain';
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const HTTP_PRECONDITION_FAILED = 412;
/** Versions as the server writes them: UTC, no zone suffix. */
const EARLIER = '2026-12-01T00:00:00';
const LATER = '2026-12-02T00:00:00';

const ChainSchema = z.object({ id: z.string(), name: z.string() });
type Chain = z.infer<typeof ChainSchema>;

const byName = (a: Chain, b: Chain): number => a.name.localeCompare(b.name);

/**
 * The calls a list made: a signed-in page's shell also reads `/v1/extension` (the extension
 * registry), which is not the list's.
 */
const toList = <C extends [string, ...(RequestInit | undefined)[]]>(calls: C[]): C[] =>
  calls.filter(([url]) => url.includes(ENDPOINT));

/** Serve one page of `chains`; returns the fetch mock. */
const serve = (chains: Chain[]): Mock<(url: string) => Promise<Response>> => {
  const fetchMock = vi.fn(async () =>
    Promise.resolve(
      new Response(JSON.stringify({ chains, pagination: { has_more: false, next_cursor: null } }), { status: HTTP_OK }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('useList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the rows with the query, in the order asked for', async () => {
    const fetchMock = serve([
      { id: '2', name: 'Zeta' },
      { id: '1', name: 'Alpha' },
    ]);
    const { result } = renderHook(
      () => useList(ENDPOINT, 'chains', ChainSchema, { params: { agent_id: 'a1' }, sort: byName }).data,
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current?.map((chain) => chain.name)).toEqual(['Alpha', 'Zeta']));
    const url = new URL(String(toList(fetchMock.mock.calls)[0]?.[0]));
    expect(`${url.origin}${url.pathname}`).toBe(`${BASE}${ENDPOINT}`);
    expect(url.searchParams.get('agent_id')).toBe('a1');
  });

  it('asks nothing while disabled', async () => {
    const fetchMock = serve([]);
    const { result } = renderHook(() => useList(ENDPOINT, 'chains', ChainSchema, { enabled: false }), {
      wrapper: TestWrapper,
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.data).toBeUndefined();
    expect(toList(fetchMock.mock.calls)).toEqual([]);
  });

  it('caches under client.url(endpoint, params), the key the packages’ list hooks use', async () => {
    serve([{ id: '1', name: 'Alpha' }]);
    const { result } = renderHook(
      () => {
        const client = useClient();
        const list = useList(ENDPOINT, 'chains', ChainSchema, { params: { agent_id: 'a1' } });
        // A hand-written hook on the same key, as the packages have today: it reads the same entry.
        const shared = useSWR<Chain[], Error>(client.url(ENDPOINT, { agent_id: 'a1' }), null);
        return { listed: list.data, shared: shared.data };
      },
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current.shared).toEqual([{ id: '1', name: 'Alpha' }]));
    expect(result.current.listed).toEqual(result.current.shared);
  });

  it('reads deleted rows under a key of their own, never the live list’s', async () => {
    const fetchMock = serve([{ id: '1', name: 'Alpha' }]);
    const { result } = renderHook(
      () => {
        const client = useClient();
        const live = useList(ENDPOINT, 'chains', ChainSchema, { params: { agent_id: 'a1' } });
        const all = useList(ENDPOINT, 'chains', ChainSchema, { params: { agent_id: 'a1' }, includeDeleted: true });
        const liveEntry = useSWR<Chain[], Error>(client.url(ENDPOINT, { agent_id: 'a1' }), null);
        return { live: live.data, all: all.data, liveEntry: liveEntry.data };
      },
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current.all).toBeDefined());
    await waitFor(() => expect(result.current.live).toBeDefined());
    const flags = toList(fetchMock.mock.calls).map(([url]) => new URL(String(url)).searchParams.get('include_deleted'));
    expect(flags).toHaveLength(2);
    expect(flags).toEqual(expect.arrayContaining(['true', null]));
    expect(result.current.liveEntry).toEqual(result.current.live);
  });
});

describe('useList writes through', () => {
  const TaskSchema = z.object({
    id: z.string(),
    name: z.string(),
    agent_id: z.string(),
    updated_at: z.string().nullable().optional(),
  });
  type Task = z.infer<typeof TaskSchema>;
  const tasks = recordApi<Task, Omit<Task, 'id'>>({ endpoint: ENDPOINT, resource: 'chain', schema: TaskSchema });
  const alpha: Task = { id: '1', name: 'Alpha', agent_id: 'a1', updated_at: EARLIER };
  const gamma: Task = { id: '3', name: 'Gamma', agent_id: 'a1', updated_at: EARLIER };

  /** Lists `rows` on GET; answers every write with `status` and `{ chain: stored }`. Returns the calls. */
  const serveWrites = (
    rows: Task[],
    stored: Task | null,
    status = HTTP_OK,
  ): Mock<(url: string, init?: RequestInit) => Promise<Response>> => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body =
        (init?.method ?? 'GET') === 'GET'
          ? { chains: rows, pagination: { has_more: false, next_cursor: null } }
          : stored === null
            ? null
            : { chain: stored };
      const read = (init?.method ?? 'GET') === 'GET';
      return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status: read ? HTTP_OK : status }));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };
  const reads = (fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>): number =>
    toList(fetchMock.mock.calls).filter(([, init]) => (init?.method ?? 'GET') === 'GET').length;

  /** A list of agent a1's tasks by name, with the client to write through. */
  const mountList = (params: Record<string, string> = { agent_id: 'a1' }) =>
    renderHook(
      () => ({
        list: useList(ENDPOINT, 'chains', TaskSchema, { params, sort: (a, b) => a.name.localeCompare(b.name) }),
        client: useClient(),
      }),
      { wrapper: TestWrapper },
    );
  const names = (rows: Task[] | undefined): string[] | undefined => rows?.map((task) => task.name);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('patches the stored row in from an update, with no second read', async () => {
    const renamed = { ...gamma, name: 'Aardvark', updated_at: LATER };
    const fetchMock = serveWrites([alpha, gamma], renamed);
    const { result } = mountList();
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']));
    await act(async () => {
      await tasks.update(result.current.client, gamma, { name: 'Aardvark' });
    });
    // Re-sorted with the list's own order.
    expect(result.current.list.data).toEqual([renamed, alpha]);
    expect(reads(fetchMock)).toBe(1);
  });

  it('inserts a created row in the sort order', async () => {
    const beta: Task = { id: '2', name: 'Beta', agent_id: 'a1', updated_at: LATER };
    const fetchMock = serveWrites([alpha, gamma], beta);
    const { result } = mountList();
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']));
    await act(async () => {
      await tasks.create(result.current.client, { name: 'Beta', agent_id: 'a1' });
    });
    expect(names(result.current.list.data)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(reads(fetchMock)).toBe(1);
  });

  it('leaves out a created row its query does not select, and drops one an update moved out', async () => {
    const elsewhere: Task = { id: '2', name: 'Beta', agent_id: 'a2', updated_at: LATER };
    const fetchMock = serveWrites([alpha, gamma], elsewhere);
    const { result } = mountList();
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']));
    await act(async () => {
      await tasks.create(result.current.client, { name: 'Beta', agent_id: 'a2' });
    });
    expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']);
    const second = serveWrites([], { ...gamma, agent_id: 'a2' });
    await act(async () => {
      await tasks.update(result.current.client, gamma, { agent_id: 'a2' });
    });
    expect(names(result.current.list.data)).toEqual(['Alpha']);
    expect(reads(fetchMock) + reads(second)).toBe(1);
  });

  it('asks again when its query cannot be checked against the stored row', async () => {
    const fetchMock = serveWrites([alpha], gamma);
    const { result } = mountList({ updated_at__after: '2026-11-01T00:00:00' });
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha']));
    await act(async () => {
      await tasks.update(result.current.client, gamma, { name: 'Gamma' });
    });
    await waitFor(() => expect(reads(fetchMock)).toBe(2));
  });

  it('takes a deleted row out', async () => {
    const fetchMock = serveWrites([alpha, gamma], null, HTTP_NO_CONTENT);
    const { result } = mountList();
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']));
    await act(async () => {
      await tasks.remove(result.current.client, gamma);
    });
    expect(names(result.current.list.data)).toEqual(['Alpha']);
    expect(reads(fetchMock)).toBe(1);
  });

  it('keeps a deleted row in a list that reads deleted rows, and asks again for it', async () => {
    const deleted = { ...gamma, deleted_at: LATER };
    const DeletedSchema = TaskSchema.extend({ deleted_at: z.string().nullable().optional() });
    const fetchMock = serveWrites([alpha, gamma], null, HTTP_NO_CONTENT);
    const { result } = renderHook(
      () => ({
        list: useList(ENDPOINT, 'chains', DeletedSchema, { params: { agent_id: 'a1' }, includeDeleted: true }),
        client: useClient(),
      }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']));
    const second = serveWrites([alpha, deleted], null, HTTP_NO_CONTENT);
    await act(async () => {
      await tasks.remove(result.current.client, gamma);
    });
    await waitFor(() => expect(result.current.list.data?.find((task) => task.id === gamma.id)?.deleted_at).toBe(LATER));
    expect(reads(fetchMock) + reads(second)).toBe(2);
  });

  it('reads the list again when a write is refused as stale (412)', async () => {
    const fetchMock = serveWrites([alpha, gamma], null, HTTP_PRECONDITION_FAILED);
    const { result } = mountList();
    await waitFor(() => expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']));
    await act(async () => {
      await expect(tasks.update(result.current.client, gamma, { name: 'Aardvark' })).rejects.toBeInstanceOf(StaleWriteError);
    });
    await waitFor(() => expect(reads(fetchMock)).toBe(2));
    expect(names(result.current.list.data)).toEqual(['Alpha', 'Gamma']);
  });

  it('upserts and removes through the hook, by the id option', async () => {
    const fetchMock = serveWrites([alpha, gamma], null);
    const { result } = renderHook(
      () =>
        useList(ENDPOINT, 'chains', TaskSchema, { sort: (a, b) => a.name.localeCompare(b.name), id: (task) => task.name }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(names(result.current.data)).toEqual(['Alpha', 'Gamma']));
    act(() => {
      // Matched by name: the row named Gamma is replaced, not added beside.
      result.current.upsert({ ...gamma, id: '9' });
      result.current.upsert({ id: '2', name: 'Beta', agent_id: 'a1' });
    });
    await waitFor(() => expect(result.current.data?.map((task) => task.id)).toEqual(['1', '2', '9']));
    act(() => {
      result.current.remove('Alpha');
    });
    await waitFor(() => expect(names(result.current.data)).toEqual(['Beta', 'Gamma']));
    expect(reads(fetchMock)).toBe(1);
  });
});

describe('useList write-through filters and unmounts', () => {
  const JobSchema = z.object({
    id: z.string(),
    name: z.string(),
    priority: z.number(),
    done: z.boolean().nullable(),
    updated_at: z.string().nullable().optional(),
  });
  type Job = z.infer<typeof JobSchema>;
  const jobs = recordApi<Job>({ endpoint: ENDPOINT, resource: 'chain', schema: JobSchema });
  const job: Job = { id: '1', name: 'Alpha', priority: 2, done: false, updated_at: EARLIER };

  /** Lists `[job]`; answers each write with the next of `stored`. */
  const serveJobs = (stored: Job[]): Mock<(url: string, init?: RequestInit) => Promise<Response>> => {
    const answers = [...stored];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body =
        (init?.method ?? 'GET') === 'GET'
          ? { chains: [job], pagination: { has_more: false, next_cursor: null } }
          : { chain: answers.shift() };
      return Promise.resolve(new Response(JSON.stringify(body), { status: HTTP_OK }));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches number and boolean fields as the query writes them, and never a null', async () => {
    const renamed = { ...job, name: 'Renamed' };
    const fetchMock = serveJobs([renamed, { ...renamed, done: null }]);
    const { result } = renderHook(
      () => ({
        list: useList(ENDPOINT, 'chains', JobSchema, { params: { priority: '2', done: 'false' } }),
        client: useClient(),
      }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current.list.data).toEqual([job]));
    // priority 2 is "2" and done false is "false": still selected, so patched, not dropped as moved out.
    await act(async () => {
      await jobs.update(result.current.client, job, { name: 'Renamed' });
    });
    expect(result.current.list.data).toEqual([renamed]);
    await act(async () => {
      await jobs.update(result.current.client, renamed, { done: null });
    });
    expect(result.current.list.data).toEqual([]);
    expect(toList(fetchMock.mock.calls).filter(([, init]) => (init?.method ?? 'GET') === 'GET')).toHaveLength(1);
  });

  it('stops taking writes once unmounted', async () => {
    serveJobs([{ ...job, name: 'Later' }]);
    const route = `${BASE}${ENDPOINT}`;
    const { result, unmount } = renderHook(() => ({ list: useList(ENDPOINT, 'chains', JobSchema), client: useClient() }), {
      wrapper: TestWrapper,
    });
    await waitFor(() => expect(result.current.list.data).toEqual([job]));
    expect(listsOn(route)).toHaveLength(1);
    const { client } = result.current;
    unmount();
    expect(listsOn(route)).toEqual([]);
    // A write after it is gone reaches no list, and raises nothing.
    await expect(jobs.update(client, job, { name: 'Later' })).resolves.toMatchObject({ name: 'Later' });
  });
});

describe('useList incremental', () => {
  const RowSchema = z.object({ id: z.string(), name: z.string(), updated_at: z.string() });
  type Row = z.infer<typeof RowSchema>;
  const alpha: Row = { id: '1', name: 'Alpha', updated_at: '2026-12-01T00:00:05.123456' };
  const gamma: Row = { id: '3', name: 'Gamma', updated_at: '2026-12-01T00:00:03' };
  const AFTER = 'updated_at__after';
  const MINUTE_MS = 60_000;
  const SETTLE_MS = 20;

  /**
   * Lists `all` on a full read and `changed` on a changed-since read, as a server without the
   * changes feed does (its feed route answers 404); returns every list URL asked.
   */
  const serveChanges = (all: Row[], changed: Row[]): string[] => {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes(`${ENDPOINT}/changes`)) {
          return Promise.resolve(new Response('', { status: HTTP_NOT_FOUND }));
        }
        if (url.includes(ENDPOINT)) {
          asked.push(url);
        }
        const chains = new URL(url).searchParams.has(AFTER) ? changed : all;
        return Promise.resolve(
          new Response(JSON.stringify({ chains, pagination: { has_more: false, next_cursor: null } }), {
            status: HTTP_OK,
          }),
        );
      }),
    );
    return asked;
  };
  const since = (asked: string[]): (string | null)[] => asked.map((url) => new URL(url).searchParams.get(AFTER));
  /** Lets a catch-up that has answered finish, so the next one isn't skipped as overlapping. */
  const settle = async (): Promise<void> => {
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, SETTLE_MS);
      });
    });
  };

  let visibility: DocumentVisibilityState = 'visible';
  /** The page goes hidden or comes back, as the browser reports it. */
  const show = (state: DocumentVisibilityState): void => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('catches up on focus with the rows changed since the newest one read, a second earlier, keeping the rest', async () => {
    const renamed = { ...gamma, name: 'Beta', updated_at: '2026-12-01T00:00:09' };
    const added = { id: '4', name: 'Delta', updated_at: '2026-12-01T00:00:08' };
    const asked = serveChanges([alpha, gamma], [renamed, added]);
    const { result } = renderHook(() => useList(ENDPOINT, 'chains', RowSchema, { sort: byName, incremental: true }), {
      wrapper: TestWrapper,
    });
    await waitFor(() => expect(result.current.data?.map((row) => row.name)).toEqual(['Alpha', 'Gamma']));
    fireEvent.focus(window);
    // Gamma is patched, Delta added, and Alpha, which did not change, stays.
    await waitFor(() => expect(result.current.data?.map((row) => row.name)).toEqual(['Alpha', 'Beta', 'Delta']));
    await settle();
    fireEvent.focus(window);
    await waitFor(() => expect(asked).toHaveLength(3));
    // No full re-read on focus: the first read, then from Alpha's version less a second (UTC, no
    // suffix, microseconds kept), then from the newest version the catch-up brought back.
    expect(since(asked)).toEqual([null, '2026-12-01T00:00:04.123456', '2026-12-01T00:00:08']);
  });

  it('reads the whole list again when the page comes back after longer than fullAfter', async () => {
    const asked = serveChanges([alpha, gamma], []);
    const now = vi.spyOn(Date, 'now');
    const start = Date.parse('2026-12-07T12:00:00Z');
    now.mockReturnValue(start);
    const { result } = renderHook(
      () => useList(ENDPOINT, 'chains', RowSchema, { incremental: { fullAfter: 10 * MINUTE_MS } }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    // A short absence catches up...
    show('hidden');
    now.mockReturnValue(start + MINUTE_MS);
    show('visible');
    await waitFor(() => expect(asked).toHaveLength(2));
    await settle();
    // ...a long one reads everything, which is how a deleted row leaves the list.
    show('hidden');
    now.mockReturnValue(start + 12 * MINUTE_MS);
    show('visible');
    await waitFor(() => expect(asked).toHaveLength(3));
    expect(since(asked)).toEqual([null, '2026-12-01T00:00:04.123456', null]);
  });

  it('merges deletions from a fetchChanges adapter, as the changes stream will send them', async () => {
    serveChanges([alpha, gamma], []);
    const fetchChanges = vi.fn(async () =>
      Promise.resolve({ upserts: [], deletedIds: [gamma.id], cursor: '2026-12-01T00:00:10' }),
    );
    const { result } = renderHook(() => useList(ENDPOINT, 'chains', RowSchema, { incremental: { fetchChanges } }), {
      wrapper: TestWrapper,
    });
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    fireEvent.focus(window);
    await waitFor(() => expect(result.current.data).toEqual([alpha]));
    expect(fetchChanges).toHaveBeenCalledWith(alpha.updated_at);
  });
});
