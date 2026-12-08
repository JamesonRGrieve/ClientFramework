// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { z } from 'zod';
import { useSearch } from './useSearch';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';
import { withSession } from '@/testing/session';

// These hooks read what a session protects: a signed-out page asks nothing (signedOut.test).
let signOut: () => void = () => undefined;
beforeEach(() => {
  signOut = withSession();
});
afterEach(() => {
  signOut();
});

const HTTP_OK = 200;
const TeamSchema = z.object({ id: z.string(), name: z.string() });
const options = { path: '/v1/team', entity: 'team', plural: 'teams', field: 'name', item: TeamSchema };

describe('useSearch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts with an empty query and no results', () => {
    const { result } = renderHook(() => useSearch(options), { wrapper: TestWrapper });
    expect(result.current.query).toBe('');
    expect(result.current.results).toEqual([]);
  });

  it('does not search until the query has two characters', () => {
    const fetchMock = vi.fn(async () => Promise.resolve(new Response('{}', { status: HTTP_OK })));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSearch(options), { wrapper: TestWrapper });
    act(() => {
      result.current.search('a');
    });
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/search'), expect.anything());
  });

  it('POSTs a contains-match on the field and returns the parsed results', async () => {
    const fetchMock = vi.fn(async () =>
      Promise.resolve(new Response(JSON.stringify({ teams: [{ id: 't1', name: 'Alpha' }] }), { status: HTTP_OK })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSearch(options), { wrapper: TestWrapper });
    act(() => {
      result.current.search('Alp');
    });
    await waitFor(() => {
      expect(result.current.results).toEqual([{ id: 't1', name: 'Alpha' }]);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `${testConfig.server.baseUrl}/v1/team/search`,
      expect.objectContaining({ method: 'POST', body: '{"team":{"name":{"inc":"Alp"}}}' }),
    );
  });

  it('clear resets the query and results', () => {
    const { result } = renderHook(() => useSearch(options), { wrapper: TestWrapper });
    act(() => {
      result.current.search('test');
    });
    act(() => {
      result.current.clear();
    });
    expect(result.current.query).toBe('');
    expect(result.current.results).toEqual([]);
  });
});

type FetchMock = Mock<(url: string, init?: RequestInit) => Promise<Response>>;

/** What a request sent as its body: these searches send JSON text. */
const sentBody = (init?: RequestInit): string => (typeof init?.body === 'string' ? init.body : '');

describe('useSearch while typing', () => {
  /** Shorter than the default wait, and longer than the test's own keystrokes. */
  const WAIT_MS = 50;
  const quick = { ...options, debounceMs: WAIT_MS };

  /** A server whose search finds one team named as the query; every request is kept. */
  const serveSearch = (): FetchMock => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const asked = z.object({ team: z.object({ name: z.object({ inc: z.string() }) }) }).parse(JSON.parse(sentBody(init)))
        .team.name.inc;
      return Promise.resolve(new Response(JSON.stringify({ teams: [{ id: asked, name: asked }] }), { status: HTTP_OK }));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };
  const searchedFor = (fetchMock: FetchMock): string[] =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/search')).map(([, init]) => sentBody(init));
  const typeQuickly = (search: (query: string) => void, text: string): void => {
    for (let end = 1; end <= text.length; end += 1) {
      act(() => {
        search(text.slice(0, end));
      });
    }
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks once for "dune" typed quickly, for dune', async () => {
    const fetchMock = serveSearch();
    const { result } = renderHook(() => useSearch(quick), { wrapper: TestWrapper });
    typeQuickly(result.current.search, 'dune');
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => {
      expect(result.current.results).toEqual([{ id: 'dune', name: 'dune' }]);
    });
    expect(searchedFor(fetchMock)).toEqual(['{"team":{"name":{"inc":"dune"}}}']);
  });

  it('keeps the last results while the next search waits and loads', async () => {
    serveSearch();
    const { result } = renderHook(() => useSearch(quick), { wrapper: TestWrapper });
    typeQuickly(result.current.search, 'dune');
    await waitFor(() => {
      expect(result.current.results).toEqual([{ id: 'dune', name: 'dune' }]);
    });
    act(() => {
      result.current.search('dunes');
    });
    expect(result.current.results).toEqual([{ id: 'dune', name: 'dune' }]);
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => {
      expect(result.current.results).toEqual([{ id: 'dunes', name: 'dunes' }]);
    });
  });

  it('asks nothing for a query still waiting when the search goes away', async () => {
    const fetchMock = serveSearch();
    const { result, unmount } = renderHook(() => useSearch(quick), { wrapper: TestWrapper });
    typeQuickly(result.current.search, 'dune');
    unmount();
    await new Promise((resolve) => {
      setTimeout(resolve, WAIT_MS * 2);
    });
    expect(searchedFor(fetchMock)).toEqual([]);
  });
});
