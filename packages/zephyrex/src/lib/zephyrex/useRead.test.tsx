// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import { z } from 'zod';
import { useRead } from './hooks';
import { withoutSession } from '@/testing/session';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

const HTTP_OK = 200;
const BASE = testConfig.server.baseUrl;
const THING_PATH = '/v1/thing';
const ThingSchema = z.object({ thing: z.object({ id: z.string() }) });

/** Answers every request with the one thing, recording what was asked. */
function serve(): Mock<(url: string) => Promise<Response>> {
  const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
    Promise.resolve(new Response(JSON.stringify({ thing: { id: 't1' } }), { status: HTTP_OK })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The URLs asked for things. */
const asked = (fetchMock: Mock<(url: string) => Promise<Response>>): string[] =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes(THING_PATH));

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useRead', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the path with its params, under the client.url key, and parses the answer', async () => {
    const fetchMock = serve();
    const { result } = renderHook(
      () =>
        useRead(THING_PATH, async (client, path, params) => ThingSchema.parse(await client.get(path, params)).thing, {
          params: { kind: 'blue' },
        }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => {
      expect(result.current.data).toEqual({ id: 't1' });
    });
    expect(asked(fetchMock)).toEqual([`${BASE}${THING_PATH}?kind=blue`]);
  });

  it('asks nothing signed out, so a public page draws no 401s', async () => {
    withoutSession();
    const fetchMock = serve();
    const { result } = renderHook(() => useRead(THING_PATH, async (client, path) => client.get(path)), {
      wrapper: TestWrapper,
    });
    await settle();
    expect(result.current.data).toBeUndefined();
    expect(asked(fetchMock)).toEqual([]);
  });

  it('asks a public route signed out', async () => {
    withoutSession();
    const fetchMock = serve();
    const { result } = renderHook(
      () => useRead(THING_PATH, async (client, path) => ThingSchema.parse(await client.get(path)).thing, { public: true }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => {
      expect(result.current.data).toEqual({ id: 't1' });
    });
    expect(asked(fetchMock)).toEqual([`${BASE}${THING_PATH}`]);
  });

  it('asks nothing while disabled or without a path', async () => {
    const fetchMock = serve();
    renderHook(() => useRead(THING_PATH, async (client, path) => client.get(path), { enabled: false }), {
      wrapper: TestWrapper,
    });
    renderHook(() => useRead(null, async (client, path) => client.get(path)), { wrapper: TestWrapper });
    await settle();
    expect(asked(fetchMock)).toEqual([]);
  });
});
