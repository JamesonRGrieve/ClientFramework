// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useApi } from './useApi';
import { ApiError } from '@/lib/api/errors';
import { configureApiClient } from '@/lib/api/client';
import { withoutSession } from '@/testing/session';

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const THINGS = '/v1/things';

/** A cache of its own per test, so no answer carries over. */
const fresh = ({ children }: { children: ReactNode }): ReactNode => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

/** The shared client answers `status` with `body`; returns the URLs it was asked. */
function answering(status: number, body: object): string[] {
  const asked: string[] = [];
  configureApiClient({
    fetchImpl: vi.fn<typeof fetch>(async (input) => {
      asked.push(input instanceof Request ? input.url : input.toString());
      return Promise.resolve(
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
      );
    }),
  });
  return asked;
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useApi', () => {
  let signIn: (() => void) | undefined;

  afterEach(() => {
    signIn?.();
    signIn = undefined;
  });

  it('answers the body, not the envelope, through the shared client as it is configured when asked', async () => {
    const asked = answering(HTTP_OK, { count: 3 });
    const { result } = renderHook(() => useApi<{ count: number }>('things', async (client) => client.get(THINGS)), {
      wrapper: fresh,
    });
    await waitFor(() => {
      expect(result.current.data).toEqual({ count: 3 });
    });
    expect(asked).toEqual([THINGS]);
  });

  it('asks nothing signed out, so a public page draws no 401s', async () => {
    signIn = withoutSession();
    const asked = answering(HTTP_OK, {});
    const { result } = renderHook(() => useApi('things', async (client) => client.get(THINGS)), { wrapper: fresh });
    await settle();
    expect(result.current.data).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('asks a route marked public signed out', async () => {
    signIn = withoutSession();
    const asked = answering(HTTP_OK, { status: 'UP' });
    const { result } = renderHook(
      () => useApi('health', async (client) => client.get('/healthz'), undefined, { public: true }),
      { wrapper: fresh },
    );
    await waitFor(() => {
      expect(result.current.data).toEqual({ status: 'UP' });
    });
    expect(asked).toEqual(['/healthz']);
  });

  it('asks nothing for a null key', async () => {
    const asked = answering(HTTP_OK, {});
    renderHook(() => useApi(null, async (client) => client.get(THINGS)), { wrapper: fresh });
    await settle();
    expect(asked).toEqual([]);
  });

  it("passes the client's error through as the hook's error", async () => {
    answering(HTTP_FORBIDDEN, { detail: 'Not yours' });
    const { result } = renderHook(() => useApi('things', async (client) => client.get(THINGS)), { wrapper: fresh });
    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(ApiError);
    });
    expect(result.current.error instanceof ApiError ? result.current.error.status : null).toBe(HTTP_FORBIDDEN);
  });
});
