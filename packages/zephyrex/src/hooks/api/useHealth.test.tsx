// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLiveness, useReadiness } from './useHealth';
import { configureApiClient } from '@/lib/api/client';
import { withoutSession } from '@/testing/session';

const HTTP_OK = 200;

const fresh = ({ children }: { children: ReactNode }): ReactNode => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

/** The shared client answers liveness ok and readiness ready; returns the URLs asked. */
function serving(): string[] {
  const asked: string[] = [];
  configureApiClient({
    fetchImpl: vi.fn<typeof fetch>(async (input) => {
      const url = input instanceof Request ? input.url : input.toString();
      asked.push(url);
      const body = url.includes('readiness') ? { status: 'ready', problems: [] } : { status: 'ok' };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: HTTP_OK,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  });
  return asked;
}

describe('the health hooks', () => {
  let signIn: (() => void) | undefined;

  afterEach(() => {
    signIn?.();
    signIn = undefined;
  });

  it('reads liveness at the origin and readiness under /v1', async () => {
    const asked = serving();
    const { result } = renderHook(() => [useLiveness(), useReadiness()], { wrapper: fresh });
    await waitFor(() => {
      expect(result.current.every(({ data }) => data !== undefined)).toBe(true);
    });
    expect([...asked].sort()).toEqual(['/healthz', '/v1/health/readiness']);
  });

  it('asks liveness signed out, for a status page, but not the admin-only readiness', async () => {
    signIn = withoutSession();
    const asked = serving();
    const { result } = renderHook(() => ({ liveness: useLiveness(), readiness: useReadiness() }), { wrapper: fresh });
    await waitFor(() => {
      expect(result.current.liveness.data?.status).toBe('ok');
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(asked).toEqual(['/healthz']);
    expect(result.current.readiness.data).toBeUndefined();
  });
});
