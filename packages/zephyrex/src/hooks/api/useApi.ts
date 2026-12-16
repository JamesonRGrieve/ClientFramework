// SPDX-License-Identifier: AGPL-3.0-or-later
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import { type ApiClient, getApiClient } from '@/lib/api/client';
import type { ApiResponse } from '@/lib/api/types';
import { useMayAsk } from '@/lib/zephyrex/hooks';

export type ApiFetcher<T> = (client: ApiClient) => Promise<ApiResponse<T>>;

export interface ApiAccess {
  /**
   * A route a signed-out page may read (health, readiness). Without it nothing is asked until there
   * is a session (or the app has no accounts), so a public page draws no 401s.
   */
  public?: boolean;
}

/**
 * Generic SWR wrapper that runs an ApiClient call. Returns the typed body
 * (response.data) — drop the envelope so consumers don't have to peel it.
 * The shared client is read when the request is sent, not when the hook renders, so a
 * configureApiClient made after mount (a deprecation listener, the app's base URL) applies to it.
 */
export function useApi<T>(
  key: string | readonly unknown[] | null,
  fetcher: ApiFetcher<T>,
  config?: SWRConfiguration<T, Error>,
  access: ApiAccess = {},
): SWRResponse<T, Error, undefined> {
  const mayAsk = useMayAsk();
  return useSWR<T, Error>(
    access.public === true || mayAsk ? key : null,
    async () => {
      const response = await fetcher(getApiClient());
      return response.data;
    },
    config,
  );
}
