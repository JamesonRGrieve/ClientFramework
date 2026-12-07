// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ZephyrexClient } from './client';
import { changedSince, listChanges, newestVersion } from './listChanges';

const BASE = 'http://api.test';
const HTTP_OK = 200;
const LATEST = '2026-12-01T00:00:09.500001';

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
      { id: '1', updated_at: '2026-12-01T00:00:05' },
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
    await expect(read('2026-12-01T00:00:05')).resolves.toEqual({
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
