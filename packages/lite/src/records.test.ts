// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiError } from './apiErrors';
import {
  collectionRoutes,
  frameworkTimestamp,
  type OwnerResolver,
  parseBody,
  type RecordRow,
  type ResourceSpec,
  recordRoutes,
} from './records';

/** A small resource kept in memory: a real store, so the handlers run end to end. */
interface NoteRow extends RecordRow {
  title: string;
}

const BASE = 'http://localhost/api/v1/note';
const OWNER = 'owner-1';
const STRANGER = 'owner-2';

interface NoteStore {
  rows: Map<string, NoteRow>;
  spec: ResourceSpec<NoteRow, { title: string }, { title?: string }>;
}

function noteStore(): NoteStore {
  const rows = new Map<string, NoteRow>();
  let next = 0;
  const spec: ResourceSpec<NoteRow, { title: string }, { title?: string }> = {
    resource: 'note',
    plural: 'notes',
    modelName: 'NoteModel',
    createSchema: z.object({ title: z.string().min(1) }),
    updateSchema: z.object({ title: z.string().min(1).exactOptional() }),
    list: async (ownerId, query) =>
      Promise.resolve(
        [...rows.values()].filter(
          (row) => row.createdById === ownerId && (query.get('title') === null || row.title === query.get('title')),
        ),
      ),
    find: async (id, ownerId) => {
      const row = rows.get(id);
      return Promise.resolve(row?.createdById === ownerId ? row : null);
    },
    insert: async (ownerId, input, stamp) => {
      next += 1;
      const row: NoteRow = {
        id: `note-${next}`,
        createdById: ownerId,
        createdAt: stamp,
        updatedAt: stamp,
        updatedById: null,
        title: input.title,
      };
      rows.set(row.id, row);
      return Promise.resolve(row);
    },
    updateIfCurrent: async (id, version, input, stamp, userId) => {
      const row = rows.get(id);
      if (row?.updatedAt.getTime() !== version.getTime()) {
        return Promise.resolve(null);
      }
      const updated = { ...row, ...input, updatedAt: stamp, updatedById: userId };
      rows.set(id, updated);
      return Promise.resolve(updated);
    },
    remove: async (id) => {
      rows.delete(id);
      return Promise.resolve();
    },
    fields: (row) => ({ title: row.title }),
  };
  return { rows, spec };
}

/** An owner resolver that, like a session check, answers asynchronously. */
const ownerAs =
  (id: string): OwnerResolver =>
  async () =>
    Promise.resolve({ id });

const refuseAll: OwnerResolver = () => {
  throw new ApiError(401, 'No authentication provided.');
};

const JSON_HEADERS = { 'content-type': 'application/json' };

function call(method: string, url: string, body?: object, headers: Record<string, string> = {}): NextRequest {
  const init = { method, headers: { ...JSON_HEADERS, ...headers } };
  return new NextRequest(url, body === undefined ? init : { ...init, body: JSON.stringify(body) });
}

const params = (id: string): { params: Promise<{ id: string }> } => ({ params: Promise.resolve({ id }) });

describe('collectionRoutes and recordRoutes', () => {
  let store: ReturnType<typeof noteStore>;
  let collection: ReturnType<typeof collectionRoutes<NoteRow, { title: string }, { title?: string }>>;
  let record: ReturnType<typeof recordRoutes<NoteRow, { title: string }, { title?: string }>>;

  beforeEach(() => {
    store = noteStore();
    collection = collectionRoutes(store.spec, ownerAs(OWNER));
    record = recordRoutes(store.spec, ownerAs(OWNER));
  });

  async function created(title = 'First'): Promise<{ id: string; etag: string }> {
    const response = await collection.POST(call('POST', BASE, { note: { title } }), params(''));
    const body = (await response.json()) as { note: { id: string } };
    return { id: body.note.id, etag: response.headers.get('etag') ?? '' };
  }

  it('creates a record with 201, its envelope and its version as the ETag', async () => {
    const response = await collection.POST(call('POST', BASE, { note: { title: 'First' } }), params(''));
    expect(response.status).toBe(201);
    const body = (await response.json()) as { note: Record<string, unknown> };
    const row = store.rows.get(String(body.note['id']));
    expect(row).toBeDefined();
    expect(body.note).toMatchObject({ title: 'First', created_by_user_id: OWNER, updated_by_user_id: null });
    expect(response.headers.get('etag')).toBe(`"${frameworkTimestamp(row?.updatedAt ?? new Date())}"`);
  });

  it('takes a bare record without the envelope, as server-framework does', async () => {
    const response = await collection.POST(call('POST', BASE, { title: 'loose' }), params(''));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ note: { title: 'loose' } });
  });

  it('refuses an envelope whose record is not an object with 422', async () => {
    const response = await collection.POST(call('POST', BASE, { note: 'loose' }), params(''));
    expect(response.status).toBe(422);
  });

  it("lists only the owner's records, windowed, with a weak ETag", async () => {
    await created('One');
    await created('Two');
    await collectionRoutes(store.spec, ownerAs(STRANGER)).POST(
      call('POST', BASE, { note: { title: 'Theirs' } }),
      params(''),
    );
    const response = await collection.GET(call('GET', `${BASE}?offset=1&limit=1`), params(''));
    const body = (await response.json()) as { notes: { title: string }[]; pagination: Record<string, unknown> };
    expect(body.notes.map((note) => note.title)).toEqual(['Two']);
    expect(body.pagination).toEqual({ offset: 1, limit: 1, total: 2, has_more: false });
    expect(response.headers.get('etag')).toMatch(/^W\/"[\da-f]{16}"$/);
  });

  it("hands the list the request's query, for the framework's field filters", async () => {
    await created('One');
    await created('Two');
    const response = await collection.GET(call('GET', `${BASE}?title=Two`), params(''));
    const body = (await response.json()) as { notes: { title: string }[] };
    expect(body.notes.map((note) => note.title)).toEqual(['Two']);
  });

  describe('updated_at__after', () => {
    /** A note last changed at `iso` (UTC). */
    async function changedAt(title: string, iso: string): Promise<void> {
      const { id } = await created(title);
      const row = store.rows.get(id);
      if (row !== undefined) {
        store.rows.set(id, { ...row, updatedAt: new Date(iso) });
      }
    }

    async function titlesAfter(query: string): Promise<{ titles: string[]; total: number }> {
      const response = await collection.GET(call('GET', `${BASE}?${query}`), params(''));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { notes: { title: string }[]; pagination: { total: number } };
      return { titles: body.notes.map((note) => note.title), total: body.pagination.total };
    }

    beforeEach(async () => {
      await changedAt('Early', '2026-12-01T08:00:00.000Z');
      await changedAt('Nine', '2026-12-01T09:00:00.000Z');
      await changedAt('Late', '2026-12-01T10:00:00.500Z');
    });

    it('lists only the rows changed strictly after it, as naive UTC', async () => {
      await expect(titlesAfter('updated_at__after=2026-12-01T09:00:00')).resolves.toEqual({
        titles: ['Late'],
        total: 1,
      });
      await expect(titlesAfter('updated_at__after=2026-12-01T08:59:59.999999')).resolves.toEqual({
        titles: ['Nine', 'Late'],
        total: 2,
      });
    });

    it('reads microseconds, Z and offsets as the server does', async () => {
      await expect(titlesAfter('updated_at__after=2026-12-01T10:00:00.499999Z')).resolves.toMatchObject({
        titles: ['Late'],
      });
      await expect(titlesAfter('updated_at__after=2026-12-01T10:00:00.500000')).resolves.toMatchObject({ titles: [] });
      // 09:30 at +01:00 is 08:30 UTC, and 06:30 at -03:00 is 09:30 UTC.
      await expect(
        titlesAfter(`updated_at__after=${encodeURIComponent('2026-12-01T09:30:00+01:00')}`),
      ).resolves.toMatchObject({ titles: ['Nine', 'Late'] });
      await expect(
        titlesAfter(`updated_at__after=${encodeURIComponent('2026-12-01T06:30:00-03:00')}`),
      ).resolves.toMatchObject({ titles: ['Late'] });
    });

    it('applies before the window, so the total and paging count only the changed rows', async () => {
      await expect(titlesAfter('updated_at__after=2026-12-01T07:00:00&offset=1&limit=1')).resolves.toEqual({
        titles: ['Nine'],
        total: 3,
      });
      await expect(titlesAfter('updated_at__after=2026-12-01T08:00:00&offset=1&limit=5')).resolves.toEqual({
        titles: ['Late'],
        total: 2,
      });
    });

    it.each([
      'yesterday',
      '2026-12-01',
      '2026-12-01 09:00:00',
      '2026-02-30T09:00:00',
      '2026-12-01T24:00:00',
      '2026-12-01T09:00:00.1234567',
      '2026-12-01T09:00:00+01:60',
    ])('refuses %s with the framework 422', async (value) => {
      const response = await collection.GET(
        call('GET', `${BASE}?updated_at__after=${encodeURIComponent(value)}`),
        params(''),
      );
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toMatchObject({
        detail: { code: 'validation_error', errors: [{ type: 'value_error', loc: ['query', 'updated_at__after'] }] },
      });
    });
  });

  it('reads one record with its links', async () => {
    const { id } = await created();
    const response = await record.GET(call('GET', `${BASE}/${id}`), params(id));
    expect(await response.json()).toMatchObject({
      _links: { self: { href: `/v1/note/${id}` }, collection: { href: '/v1/note' } },
    });
  });

  it("answers another owner's record as not found", async () => {
    const { id } = await created();
    const response = await recordRoutes(store.spec, ownerAs(STRANGER)).GET(call('GET', `${BASE}/${id}`), params(id));
    expect(response.status).toBe(404);
  });

  it('needs If-Match to update (428), refuses a stale one (412 with current), and saves a current one', async () => {
    const { id, etag } = await created();
    const url = `${BASE}/${id}`;
    expect((await record.PUT(call('PUT', url, { note: { title: 'x' } }), params(id))).status).toBe(428);

    const stale = await record.PUT(
      call('PUT', url, { note: { title: 'x' } }, { 'if-match': '"1999-01-01T00:00:00.000000"' }),
      params(id),
    );
    expect(stale.status).toBe(412);
    expect(((await stale.json()) as { current: { title: string } }).current.title).toBe('First');

    const saved = await record.PUT(call('PUT', url, { note: { title: 'Second' } }, { 'if-match': etag }), params(id));
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { note: { title: string; updated_by_user_id: string } }).note).toMatchObject({
      title: 'Second',
      updated_by_user_id: OWNER,
    });
    expect(saved.headers.get('etag')).not.toBe(etag);
  });

  it('needs If-Match to delete, then answers 204', async () => {
    const { id, etag } = await created();
    const url = `${BASE}/${id}`;
    expect((await record.DELETE(call('DELETE', url), params(id))).status).toBe(428);
    expect((await record.DELETE(call('DELETE', url, undefined, { 'if-match': etag }), params(id))).status).toBe(204);
    expect(store.rows.has(id)).toBe(false);
  });

  it("answers with the resolver's refusal", async () => {
    const response = await collectionRoutes(store.spec, refuseAll).GET(call('GET', BASE), params(''));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ detail: 'No authentication provided.' });
  });
});

describe('parseBody', () => {
  const Kit = z.object({ name: z.string() });

  it('unwraps the resource’s envelope, or takes a bare record', () => {
    expect(parseBody(Kit, { application: { name: 'Hive' } }, 'application')).toEqual({ name: 'Hive' });
    expect(parseBody(Kit, { name: 'Spire' }, 'application')).toEqual({ name: 'Spire' });
  });

  it('refuses a record that fails the schema with the framework’s 422', () => {
    let refused: ApiError | null = null;
    try {
      parseBody(Kit, { application: { name: 7 } }, 'application');
    } catch (error) {
      if (error instanceof ApiError) {
        refused = error;
      }
    }
    expect(refused?.status).toBe(422);
    expect(refused?.detail).toMatchObject({
      message: 'Validation error',
      code: 'validation_error',
      errors: [{ type: 'value_error', loc: ['name'] }],
    });
  });
});
