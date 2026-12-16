// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import useSWR, { type Key, type SWRConfiguration, type SWRResponse } from 'swr';

/**
 * `useSWR(key, read, options)` with swr's Config type named, so its answer is fully typed.
 *
 * swr 2.5's two-argument overloads (`useSWR(key, read)`) return `SWRResponse<Data, Error>`, which leaves Config `any`.
 * Under `type-coverage --strict` every read of such an answer (`.data`, `.error`, `.mutate`) then counts as untyped,
 * and a hook that returns it as `SWRResponse<T, Error, undefined>` trips no-unsafe-return. A call with the options
 * argument, even when it is undefined, takes the overload that names Config, and `data` stays `T | undefined`.
 */
export function useTypedSWR<T>(
  key: Key,
  read: () => Promise<T>,
  options?: SWRConfiguration<T, Error>,
): SWRResponse<T, Error, undefined> {
  return useSWR<T, Error>(key, read, options);
}
