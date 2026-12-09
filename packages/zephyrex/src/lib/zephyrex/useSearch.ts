// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback, useEffect, useState } from 'react';
import useSWR from 'swr';
import { z } from 'zod';
import { useClient, useProtectedKey } from './hooks';

const MIN_QUERY_LENGTH = 2;
const DEFAULT_DEBOUNCE_MS = 300;

export interface SearchOptions<T> {
  /** The resource's route, e.g. `/v1/team`; the search runs as POST `${path}/search`. */
  path: string;
  /** The resource's singular body key, e.g. `team`. */
  entity: string;
  /** The response's list key, e.g. `teams`. */
  plural: string;
  /** The string field to match, e.g. `name`. */
  field: string;
  /** Each result's shape. */
  item: z.ZodType<T>;
  /**
   * How long the query must hold still before it is searched (300 ms). Pass 0 when the input
   * already waits, as `SearchInput` does before its `onSearch`: one wait is enough.
   */
  debounceMs?: number;
}

export interface SearchState<T> {
  /** What was typed, at once; the search follows once it holds still. */
  query: string;
  search: (query: string) => void;
  clear: () => void;
  /** The last search's results, kept while the next one loads; none below two characters. */
  results: T[];
  error: Error | undefined;
  /** Whether a search is waiting or under way for what was typed. */
  isLoading: boolean;
}

/** `value` once it has held for `ms`. A change within that time, or unmounting, drops the wait. */
function useSettled(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (ms <= 0) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setSettled(value);
    }, ms);
    return (): void => clearTimeout(timer);
  }, [value, ms]);
  return ms <= 0 ? value : settled;
}

/**
 * Search a resource with the server's generic search route: records whose `field`
 * contains the query (`{ [entity]: { [field]: { inc: query } } }`). Needs two characters, and
 * searches once the query has held still for `debounceMs`: typing "dune" quickly asks once.
 */
export function useSearch<T>({
  path,
  entity,
  plural,
  field,
  item,
  debounceMs = DEFAULT_DEBOUNCE_MS,
}: SearchOptions<T>): SearchState<T> {
  const client = useClient();
  const [query, setQuery] = useState('');
  const settled = useSettled(query, debounceMs);
  const searched = useProtectedKey(`${path}/search`);
  // Below two characters there is nothing to show, at once; otherwise the last query that held.
  const asked = query.length < MIN_QUERY_LENGTH || settled.length < MIN_QUERY_LENGTH ? null : settled;

  const { data, error, isLoading } = useSWR<T[], Error>(
    searched === null || asked === null ? null : [searched, field, asked],
    async () => {
      const response = await client.post(`${path}/search`, { [entity]: { [field]: { inc: asked } } });
      return z.object({ [plural]: z.array(item) }).parse(response)[plural] ?? [];
    },
    { keepPreviousData: true },
  );

  const search = useCallback((next: string) => {
    setQuery(next);
  }, []);

  const clear = useCallback(() => {
    setQuery('');
  }, []);

  const waiting = query.length >= MIN_QUERY_LENGTH && query !== settled;
  return {
    query,
    search,
    clear,
    // keepPreviousData would hold the last results for no query too: there, there are none.
    results: asked === null ? [] : (data ?? []),
    error: asked === null ? undefined : error,
    isLoading: waiting || (asked !== null && isLoading),
  };
}
