// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ZephyrexClient } from './client';
import { changedSince, changesFeed, type FetchChanges, listChanges, newestVersion } from './listChanges';

const BASE = 'http://api.test';
const HTTP_OK = 200;
const LATEST = '2026-12-01T00:00:09.500001';
/** A version, and the changed-since cursor the reads start from. */
const CURSOR = '2026-12-01T00:00:05';
/** A second after the cursor. */
const SIXTH_SECOND = '2026-12-01T00:00:06';

describe('changedSince', () => {
  it('starts a second before the cursor, in UTC with no zone suffix, microseconds kept', () => {
    expect(changedSince('2026-12-01T00:00:05.123456')).toBe('2026-12-01T00:00:04.123456');
    expect(changedSince('2026-12-01T00:00:00')).toBe('2026-11-30T23:59:59');
  });

  it('moves a zoned cursor to UTC and drops the suffix', () => {
    expect(changedSince('2026-12-01T00:00:05.120Z')).toBe('2026-12-01T00:00:04.120');
    expect(changedSince('2026-12-01T02:00:05.000+02:00')).toBe('2026-12-01T00:00:04.000');
  });
});

describe('newestVersion', () => {
  it('is the newest updated_at, or created_at for a row never updated', () => {
    const rows = [
      { id: '1', updated_at: CURSOR },
      { id: '2', updated_at: null, created_at: LATEST },
      { id: '3', updated_at: '2026-12-01T00:00:09.5' },
    ];
    expect(newestVersion(rows)).toBe(LATEST);
  });

  it('keeps the cursor when nothing newer came back, and is null with nothing versioned', () => {
    expect(newestVersion([{ id: '1', updated_at: '2026-12-01T00:00:01' }], LATEST)).toBe(LATEST);
    expect(newestVersion([{ id: '1' }])).toBeNull();
  });
});

describe('listChanges', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the list with its query and updated_at__after, and answers the next cursor', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ tasks: [{ id: '1', updated_at: LATEST }], pagination: { has_more: false, next_cursor: null } }),
          { status: HTTP_OK },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const read = listChanges(
      new ZephyrexClient({ baseUrl: BASE }),
      '/v1/task',
      'tasks',
      z.object({ id: z.string(), updated_at: z.string() }),
      { project_id: 'p1' },
    );
    await expect(read(CURSOR)).resolves.toEqual({
      upserts: [{ id: '1', updated_at: LATEST }],
      deletedIds: [],
      cursor: LATEST,
    });
    const [input] = fetchMock.mock.calls[0] ?? [];
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.searchParams.get('project_id')).toBe('p1');
    expect(url.searchParams.get('updated_at__after')).toBe('2026-12-01T00:00:04');
  });
});

describe('changesFeed', () => {
  const Task = z.object({ id: z.string(), name: z.string(), updated_at: z.string() });
  const HTTP_NOT_FOUND = 404;
  const HTTP_METHOD_NOT_ALLOWED = 405;
  const HTTP_UNPROCESSABLE = 422;
  const task = (id: string, name: string, at: string): z.infer<typeof Task> => ({ id, name, updated_at: at });
  const changed = (row: z.infer<typeof Task>): object => ({ changed_at: `${row.updated_at}Z`, record: row });
  const deleted = (id: string, at: string): object => ({ id, deleted_at: `${at}Z` });
  const listPage = (rows: object[]): object => ({ tasks: rows, pagination: { has_more: false, next_cursor: null } });

  /** Answers `/changes` with `pages` in turn (or `status`), and the list route with `listed`; returns every URL asked. */
  const serve = ({ pages = [], status, listed = [] }: { pages?: object[]; status?: number; listed?: object[] }): URL[] => {
    const asked: URL[] = [];
    let page = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        asked.push(url);
        if (!url.pathname.endsWith('/changes')) {
          return Promise.resolve(new Response(JSON.stringify(listPage(listed)), { status: HTTP_OK }));
        }
        if (status !== undefined) {
          return Promise.resolve(new Response('{"detail":"Not Found"}', { status }));
        }
        const body = pages[page] ?? { changes: [], next: null };
        page += 1;
        return Promise.resolve(new Response(JSON.stringify(body), { status: HTTP_OK }));
      }),
    );
    return asked;
  };
  const feedOf = (endpoint: string, params?: Record<string, string>): FetchChanges<z.infer<typeof Task>> =>
    changesFeed(new ZephyrexClient({ baseUrl: BASE }), endpoint, 'tasks', Task, params);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows next with since held until it is null, a second before the cursor, as UTC with a Z', async () => {
    const a = task('a', 'Alpha', SIXTH_SECOND);
    const b = task('b', 'Beta', '2026-12-01T00:00:07.25');
    const asked = serve({
      pages: [
        { changes: [changed(a)], next: 'p2' },
        { changes: [changed(b)], next: null },
      ],
    });
    // The cursor is the newest changed_at, moved to the server's unzoned UTC.
    await expect(feedOf('/v1/paged')(CURSOR)).resolves.toEqual({
      upserts: [a, b],
      deletedIds: [],
      cursor: '2026-12-01T00:00:07.250',
    });
    expect(asked.map((url) => url.pathname)).toEqual(['/v1/paged/changes', '/v1/paged/changes']);
    expect(asked.map((url) => Object.fromEntries(url.searchParams))).toEqual([
      { since: '2026-12-01T00:00:04Z', limit: '500' },
      { since: '2026-12-01T00:00:04Z', limit: '500', after: 'p2' },
    ]);
  });

  it('takes out the rows deleted since, keeping each row’s last change', async () => {
    const renamed = task('a', 'Alpha 2', SIXTH_SECOND);
    const restored = task('c', 'Gamma', '2026-12-01T00:00:09');
    serve({
      pages: [
        {
          changes: [changed(renamed), deleted('b', '2026-12-01T00:00:07'), deleted('c', '2026-12-01T00:00:08')],
          next: 'p2',
        },
        { changes: [changed(restored), deleted('a', '2026-12-01T00:00:10')], next: null },
      ],
    });
    const read = await feedOf('/v1/tombstones')(CURSOR);
    expect(read.upserts).toEqual([restored]);
    expect([...read.deletedIds].sort((x, y) => x.localeCompare(y))).toEqual(['a', 'b']);
    // The newest change is a deletion: the next read starts there.
    expect(read.cursor).toBe('2026-12-01T00:00:10.000');
  });

  it('keeps the cursor when nothing changed', async () => {
    serve({ pages: [{ changes: [], next: null }] });
    await expect(feedOf('/v1/quiet')(CURSOR)).resolves.toEqual({ upserts: [], deletedIds: [], cursor: CURSOR });
  });

  it.each([HTTP_NOT_FOUND, HTTP_METHOD_NOT_ALLOWED, HTTP_UNPROCESSABLE])(
    'falls back to updated_at__after when the feed answers %i, and remembers it for the session',
    async (status) => {
      const a = task('a', 'Alpha', SIXTH_SECOND);
      const asked = serve({ status, listed: [a] });
      const endpoint = `/v1/old${String(status)}`;
      const read = feedOf(endpoint);
      await expect(read(CURSOR)).resolves.toEqual({ upserts: [a], deletedIds: [], cursor: a.updated_at });
      await read(a.updated_at);
      // A second feed of the same route, too, goes straight to the list.
      await feedOf(endpoint)(a.updated_at);
      expect(asked.map((url) => url.pathname)).toEqual([`${endpoint}/changes`, endpoint, endpoint, endpoint]);
      expect(asked[1]?.searchParams.get('updated_at__after')).toBe('2026-12-01T00:00:04');
    },
  );

  it('never asks a feed for a list with a query, a nested route, or a list of deleted rows', async () => {
    const asked = serve({});
    const client = new ZephyrexClient({ baseUrl: BASE });
    await feedOf('/v1/filtered', { project_id: 'p1' })(CURSOR);
    await feedOf('/v1/team/t1/user')(CURSOR);
    await changesFeed(client, '/v1/archive', 'tasks', Task, {}, { includeDeleted: true })(CURSOR);
    expect(asked.map((url) => url.pathname)).toEqual(['/v1/filtered', '/v1/team/t1/user', '/v1/archive']);
    expect(asked.every((url) => url.searchParams.has('updated_at__after'))).toBe(true);
  });
});
