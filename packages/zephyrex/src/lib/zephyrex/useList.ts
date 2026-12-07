// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useEffect, useRef } from 'react';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import type { z } from 'zod';
import { type JsonRecord, LIST_MAX_ROWS, type ListOptions } from './client';
import { useClient } from './hooks';
import { watchList } from './listCache';

export interface UseListOptions<T> extends ListOptions {
  /** The query every page carries, e.g. `{ chain_id: id }`. */
  params?: Record<string, string>;
  /** Puts the rows in the order to show them. */
  sort?: (a: T, b: T) => number;
  /** A row's id, which `upsert` and `remove` match rows by. Default `row.id`. */
  id?: (row: T) => string;
  /** False asks nothing (the key is null), e.g. until an id is known. Default true. */
  enabled?: boolean;
  /** SWR's own options, such as `refreshInterval`. */
  swr?: SWRConfiguration<T[], Error>;
}

/** Writes into the cached rows without asking the server again. */
export interface ListWrites<T> {
  /** Puts the stored `row` in the cached rows, over the one with its id or as a new one, in the sort order. */
  upsert: (row: T) => void;
  /** Takes row `id` out of the cached rows. */
  remove: (id: string) => void;
}

export type ListResponse<T> = SWRResponse<T[], Error> & ListWrites<T>;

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
 * revalidates (SWR's default), so another tab's changes arrive.
 */
export function useList<T>(
  endpoint: string,
  plural: string,
  schema: z.ZodType<T>,
  { params, sort, id = idField, enabled = true, swr, maxRows }: UseListOptions<T> = {},
): ListResponse<T> {
  const client = useClient();
  const key = enabled ? client.url(endpoint, params) : null;
  const response = useSWR<T[], Error>(
    key,
    async () => {
      const rows = await client.list(endpoint, plural, schema, params, maxRows === undefined ? {} : { maxRows });
      return sort === undefined ? rows : rows.sort(sort);
    },
    swr,
  );
  const { mutate } = response;

  /** `row` over the cached one with its id, or added; the rows re-sorted. Null when there are no rows to add it to. */
  const withRow = (rows: T[], row: T): T[] => {
    const rowId = id(row);
    const at = rows.findIndex((cached) => id(cached) === rowId);
    const next = at === -1 ? [...rows, row] : rows.with(at, row);
    return sort === undefined ? next : next.toSorted(sort);
  };
  const upsert = (row: T): void => {
    void mutate((rows) => (rows === undefined ? rows : withRow(rows, row)), { revalidate: false });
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
  const latest = useRef({ put, remove, mutate });
  useEffect(() => {
    latest.current = { put, remove, mutate };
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
      drop: (rowId) => {
        latest.current.remove(rowId);
      },
      refresh: () => {
        void latest.current.mutate();
      },
    });
  }, [route, key]);

  return Object.assign(response, { upsert, remove });
}
