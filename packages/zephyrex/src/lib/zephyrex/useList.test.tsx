// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import useSWR from 'swr';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import { z } from 'zod';
import { useClient } from './hooks';
import { useList } from './useList';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

const BASE = testConfig.server.baseUrl;
const ENDPOINT = '/v1/chain';
const HTTP_OK = 200;

const ChainSchema = z.object({ id: z.string(), name: z.string() });
type Chain = z.infer<typeof ChainSchema>;

const byName = (a: Chain, b: Chain): number => a.name.localeCompare(b.name);

/** Serve one page of `chains`; returns the fetch mock. */
const serve = (chains: Chain[]): Mock<(url: string) => Promise<Response>> => {
  const fetchMock = vi.fn(async () =>
    Promise.resolve(
      new Response(JSON.stringify({ chains, pagination: { has_more: false, next_cursor: null } }), { status: HTTP_OK }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('useList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the rows with the query, in the order asked for', async () => {
    const fetchMock = serve([
      { id: '2', name: 'Zeta' },
      { id: '1', name: 'Alpha' },
    ]);
    const { result } = renderHook(
      () => useList(ENDPOINT, 'chains', ChainSchema, { params: { agent_id: 'a1' }, sort: byName }).data,
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current?.map((chain) => chain.name)).toEqual(['Alpha', 'Zeta']));
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(`${url.origin}${url.pathname}`).toBe(`${BASE}${ENDPOINT}`);
    expect(url.searchParams.get('agent_id')).toBe('a1');
  });

  it('asks nothing while disabled', async () => {
    const fetchMock = serve([]);
    const { result } = renderHook(() => useList(ENDPOINT, 'chains', ChainSchema, { enabled: false }), {
      wrapper: TestWrapper,
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.data).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('caches under client.url(endpoint, params), the key the packages’ list hooks use', async () => {
    serve([{ id: '1', name: 'Alpha' }]);
    const { result } = renderHook(
      () => {
        const client = useClient();
        const list = useList(ENDPOINT, 'chains', ChainSchema, { params: { agent_id: 'a1' } });
        // A hand-written hook on the same key, as the packages have today: it reads the same entry.
        const shared = useSWR<Chain[], Error>(client.url(ENDPOINT, { agent_id: 'a1' }), null);
        return { listed: list.data, shared: shared.data };
      },
      { wrapper: TestWrapper },
    );
    await waitFor(() => expect(result.current.shared).toEqual([{ id: '1', name: 'Alpha' }]));
    expect(result.current.listed).toEqual(result.current.shared);
  });
});
