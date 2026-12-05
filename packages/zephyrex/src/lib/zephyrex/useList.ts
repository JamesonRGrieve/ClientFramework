// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import type { z } from 'zod';
import type { ListOptions } from './client';
import { useClient } from './hooks';

export interface UseListOptions<T> extends ListOptions {
  /** The query every page carries, e.g. `{ chain_id: id }`. */
  params?: Record<string, string>;
  /** Puts the rows in the order to show them. */
  sort?: (a: T, b: T) => number;
  /** False asks nothing (the key is null), e.g. until an id is known. Default true. */
  enabled?: boolean;
  /** SWR's own options, such as `refreshInterval`. */
  swr?: SWRConfiguration<T[], Error>;
}

/**
 * The rows of a paginated list route, read with `client.list` and cached by SWR under
 * `client.url(endpoint, params)`: the key the packages' own list hooks use, so a `mutate` of that
 * key, or another hook reading it, shares the same cache entry.
 */
export function useList<T>(
  endpoint: string,
  plural: string,
  schema: z.ZodType<T>,
  { params, sort, enabled = true, swr, maxRows }: UseListOptions<T> = {},
): SWRResponse<T[], Error> {
  const client = useClient();
  return useSWR<T[], Error>(
    enabled ? client.url(endpoint, params) : null,
    async () => {
      const rows = await client.list(endpoint, plural, schema, params, maxRows === undefined ? {} : { maxRows });
      return sort === undefined ? rows : rows.sort(sort);
    },
    swr,
  );
}
