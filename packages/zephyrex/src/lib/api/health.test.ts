// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from './client';
import { fetchHealth, fetchLiveness, fetchReadiness } from './health';

const HTTP_OK = 200;

/** The URL each fetcher asks, on the template's baseUrl ''. */
async function askedBy<T>(fetcher: (client: ApiClient) => Promise<T>): Promise<string> {
  const fetchImpl = vi.fn<typeof fetch>(async () =>
    Promise.resolve(new Response(JSON.stringify({ status: 'UP' }), { status: HTTP_OK })),
  );
  await fetcher(new ApiClient({ baseUrl: '', fetchImpl }));
  const [input] = fetchImpl.mock.calls[0] ?? [''];
  return input instanceof Request ? input.url : input.toString();
}

describe('the health fetchers', () => {
  it('asks the health detail under /v1, which the app proxies to the server', async () => {
    expect(await askedBy(fetchHealth)).toBe('/v1/health');
  });

  it('asks the liveness and readiness probes at the app origin, where exact proxies serve them', async () => {
    expect(await askedBy(fetchLiveness)).toBe('/healthz');
    expect(await askedBy(fetchReadiness)).toBe('/readyz');
  });
});
