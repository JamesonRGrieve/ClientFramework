// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useEffect, useRef } from 'react';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import type { z } from 'zod';
import { type JsonRecord, LIST_MAX_ROWS, type ListOptions } from './client';
import { useClient, useMayAsk } from './hooks';
import { watchList } from './listCache';
import { changesFeed, type FetchChanges, FULL_REREAD_AFTER_MS, newestVersion } from './listChanges';

export interface UseListOptions<T> extends ListOptions {
  /** The query every page carries, e.g. `{ chain_id: id }`. */
  params?: Record<string, string>;
  /** Puts the rows in the order to show them. */
  sort?: (a: T, b: T) => number;
  /** A row's id, which `upsert` and `remove` match rows by. Default `row.id`. */
  id?: (row: T) => string;
  /** False asks nothing (the key is null), e.g. until an id is known. Default true. */
  enabled?: boolean;
  /**
   * A route a signed-out page may read. Without it a list asks nothing until there is a session
   * (or the app has no accounts), so a public page draws no 401s.
   */
  public?: boolean;
  /** SWR's own options, such as `refreshInterval`. */
  swr?: SWRConfiguration<T[], Error>;
  /**
   * Catch up by asking only for what changed: true, or the details below. The first read is the
   * whole list; after it, focus (and `every`, if set) reads the rows changed since the newest
   * version already read and merges them. A page away longer than `fullAfter` reads the whole list
   * again, which is how deleted rows leave a list the changes feed doesn't cover (one with a query,
   * or on a server without the feed): `changesFeed` reports deletions for the rest.
   * SWR's focus revalidation is off for it unless `swr` turns it back on.
   */
  incremental?:
    | boolean
    | {
        /** Also catch up on this interval, in ms. */
        every?: number;
        /** Away longer than this (ms) reads the whole list again. Default 10 minutes. */
        fullAfter?: number;
        /** Reads the changes since a cursor; default `changesFeed` over the list's own route and query. */
        fetchChanges?: FetchChanges<T>;
      };
}

/** Writes into the cached rows without asking the server again. */
export interface ListWrites<T> {
  /** Puts the stored `row` in the cached rows, over the one with its id or as a new one, in the sort order. */
  upsert: (row: T) => void;
  /** Takes row `id` out of the cached rows. */
  remove: (id: string) => void;
}

export type ListResponse<T> = SWRResponse<T[], Error, undefined> & ListWrites<T>;

/** `row.id`, for rows whose id is there as a string or number. */
const idField = <T>(row: T): string => {
  if (typeof row === 'object' && row !== null && 'id' in row) {
    const { id } = row;
    if (typeof id === 'string' || typeof id === 'number') {
      return String(id);
    }
  }
  throw new Error('useList: a row has no id; pass the id option to say what identifies one');
};

/**
 * Whether `row` is one the query `params` selects: true or false when each param is a plain
 * `field=value` match on a field the row carries as a string, number, boolean or null (which no
 * query value matches); null when the row can't be checked (an operator such as
 * `updated_at__after`, a param that isn't a field, or an object field).
 */
function selects(params: Record<string, string> | undefined, row: JsonRecord): boolean | null {
  if (params === undefined) {
    return true;
  }
  const fields = new Map(Object.entries(row));
  let all = true;
  for (const [name, wanted] of Object.entries(params)) {
    const value = fields.get(name);
    if (name.includes('__') || !fields.has(name)) {
      return null;
    }
    if (value === null) {
      // A query value is never null, so a null field never matches it.
      all = false;
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      // As the query carries it: 3 is "3", true is "true".
      all &&= String(value) === wanted;
    } else {
      return null;
    }
  }
  return all;
}

/**
 * The rows of a paginated list route, read with `client.list` and cached by SWR under
 * `client.url(endpoint, params)`: the key the packages' own list hooks use, so a `mutate` of that
 * key, or another hook reading it, shares the same cache entry.
 *
 * `upsert` and `remove` write into the cached rows without asking the server again, and the writes
 * of `recordApi` on the same endpoint reach every mounted list through them: a stored row is
 * patched in where the list's query selects it and taken out where it no longer does. Focus still
 * revalidates (SWR's default), so another tab's changes arrive; with `incremental` it reads only what
 * changed since, and the whole list again only after a long absence.
 */
export function useList<T>(
  endpoint: string,
  plural: string,
  schema: z.ZodType<T>,
  {
    params,
    sort,
    id = idField,
    enabled = true,
    swr,
    maxRows,
    includeDeleted = false,
    incremental,
    public: open = false,
  }: UseListOptions<T> = {},
): ListResponse<T> {
  const client = useClient();
  const mayAsk = useMayAsk();
  // A signed-out page asks nothing, unless the route is one it may read (`public`).
  const key =
    // Deleted rows read under a key of their own (the URL as sent), never sharing the live list's cache.
    enabled && (open || mayAsk)
      ? client.url(endpoint, includeDeleted ? { ...params, include_deleted: 'true' } : params)
      : null;
  const changes = incremental === undefined || incremental === false ? null : incremental === true ? {} : incremental;
  const listOptions = { ...(maxRows === undefined ? {} : { maxRows }), ...(includeDeleted ? { includeDeleted } : {}) };
  // Where the next changed-since read starts: the newest version the last read brought back.
  const cursor = useRef<string | null>(null);
  const response = useSWR<T[], Error>(
    key,
    async () => {
      const rows = await client.list(endpoint, plural, schema, params, listOptions);
      cursor.current = newestVersion(rows);
      return sort === undefined ? rows : rows.sort(sort);
    },
    // An incremental list catches up on focus itself, with a full read only after a long absence.
    changes === null ? swr : { revalidateOnFocus: false, ...swr },
  );
  const { mutate } = response;

  /** `incoming` over the cached rows with their ids, the rest added; re-sorted once. */
  const withRows = (rows: T[], incoming: readonly T[]): T[] => {
    const byId = new Map(rows.map((row) => [id(row), row]));
    for (const row of incoming) {
      byId.set(id(row), row);
    }
    const next = [...byId.values()];
    return sort === undefined ? next : next.toSorted(sort);
  };
  const withRow = (rows: T[], row: T): T[] => withRows(rows, [row]);
  const upsert = (row: T): void => {
    void mutate((rows) => (rows === undefined ? rows : withRow(rows, row)), { revalidate: false });
  };

  /** Moves the cursor on from `from` to `to`, unless a full read reset it while the catch-up ran. */
  const advance = (from: string, to: string | null): void => {
    if (cursor.current === from) {
      cursor.current = to ?? from;
    }
  };

  /**
   * Reads what changed since the cursor and merges it: changed rows through the same upsert, deleted
   * ones out, and every other cached row kept (it is unchanged, not gone). With no cursor yet
   * (nothing read, or no row versioned), reads the whole list instead.
   */
  const catchUp = async (): Promise<void> => {
    const since = cursor.current;
    if (since === null || changes === null) {
      await mutate();
      return;
    }
    const read = changes.fetchChanges ?? changesFeed(client, endpoint, plural, schema, params, listOptions);
    const { upserts, deletedIds, cursor: next } = await read(since);
    const gone = new Set(deletedIds);
    await mutate(
      (rows) =>
        rows === undefined
          ? rows
          : withRows(
              rows.filter((row) => !gone.has(id(row))),
              upserts,
            ),
      { revalidate: false },
    );
    advance(since, next);
  };
  const remove = (rowId: string): void => {
    void mutate((rows) => rows?.filter((cached) => id(cached) !== rowId), { revalidate: false });
  };

  /**
   * A row a write stored, from `recordApi`: patched in when the query selects it, taken out when it
   * no longer does; asked for again when the row can't be read or checked, or when adding it would
   * pass the rows read (`maxRows`), which a full list stops short of.
   */
  const put = (stored: JsonRecord): void => {
    const parsed = schema.safeParse(stored);
    const selected = selects(params, stored);
    if (!parsed.success || selected === null) {
      void mutate();
      return;
    }
    const row = parsed.data;
    if (!selected) {
      remove(id(row));
      return;
    }
    let full = false;
    void mutate(
      (rows) => {
        if (rows === undefined) {
          return rows;
        }
        if (rows.length >= (maxRows ?? LIST_MAX_ROWS) && !rows.some((cached) => id(cached) === id(row))) {
          full = true;
          return rows;
        }
        return withRow(rows, row);
      },
      { revalidate: false },
    ).then(async () => (full ? mutate() : undefined));
  };

  // recordApi's writes reach this list through the latest of these, without re-registering per render.
  const latest = useRef({ put, remove, mutate, catchUp });
  useEffect(() => {
    latest.current = { put, remove, mutate, catchUp };
  });
  const route = client.url(endpoint);
  useEffect(() => {
    if (key === null) {
      return undefined;
    }
    return watchList(route, {
      put: (row) => {
        latest.current.put(row);
      },
      // A list that reads deleted rows still shows a deleted one, now with deleted_at: ask again.
      drop: (rowId) => {
        if (includeDeleted) {
          void latest.current.mutate();
        } else {
          latest.current.remove(rowId);
        }
      },
      refresh: () => {
        void latest.current.mutate();
      },
    });
  }, [route, key, includeDeleted]);

  // Incremental: catch up when the page comes back and on the interval. Back after longer than
  // fullAfter, read the whole list, since a changed-since read never shows a deleted row.
  const every = changes?.every;
  const fullAfter = changes?.fullAfter ?? FULL_REREAD_AFTER_MS;
  const watching = key !== null && changes !== null;
  useEffect(() => {
    if (!watching) {
      return undefined;
    }
    let hiddenAt: number | null = null;
    let busy = false;
    const read = (full: boolean): void => {
      if (busy) {
        return;
      }
      busy = true;
      const reading = full ? latest.current.mutate() : latest.current.catchUp();
      // A failed catch-up leaves the rows unsure, so read them all.
      void reading
        .catch(async () => latest.current.mutate())
        .finally(() => {
          busy = false;
        });
    };
    const onBack = (): void => {
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      read(away > fullAfter);
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else {
        onBack();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onBack);
    const timer = every === undefined ? undefined : setInterval(() => read(false), every);
    return (): void => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onBack);
      clearInterval(timer);
    };
  }, [watching, every, fullAfter]);

  return Object.assign(response, { upsert, remove });
}
