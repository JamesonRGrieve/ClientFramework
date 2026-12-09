// SPDX-License-Identifier: AGPL-3.0-or-later
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { describe, expect, it, vi } from 'vitest';
import { useDlq, useDlqActions, useFailedServices, useServiceActions } from './useAdmin';
import { configureApiClient } from '@/lib/api/client';

const HTTP_OK = 200;

const fresh = ({ children }: { children: ReactNode }): ReactNode => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

/** The shared client answers `body`; returns each call's method and URL. */
function answering(body: object): string[] {
  const sent: string[] = [];
  configureApiClient({
    fetchImpl: vi.fn<typeof fetch>(async (input, init) => {
      sent.push(`${init?.method ?? 'GET'} ${input instanceof Request ? input.url : input.toString()}`);
      return Promise.resolve(
        new Response(JSON.stringify(body), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } }),
      );
    }),
  });
  return sent;
}

describe('the admin hooks', () => {
  it('useDlq reads the dead letters with its query', async () => {
    const sent = answering({ items: [] });
    const { result } = renderHook(() => useDlq({ extension: 'email' }), { wrapper: fresh });
    await waitFor(() => {
      expect(result.current.data).toEqual({ items: [] });
    });
    expect(sent).toEqual(['GET /admin/dlq?extension=email']);
  });

  it('useFailedServices reads the failed services', async () => {
    const sent = answering([{ name: 'mail', failed: true }]);
    const { result } = renderHook(() => useFailedServices(), { wrapper: fresh });
    await waitFor(() => {
      expect(result.current.data).toEqual([{ name: 'mail', failed: true }]);
    });
    expect(sent).toEqual(['GET /admin/services']);
  });

  it('the actions are the same object each render, and each POSTs its route', async () => {
    const sent = answering({});
    const { result, rerender } = renderHook(() => ({ dlq: useDlqActions(), services: useServiceActions() }));
    const first = result.current;
    rerender();
    expect(result.current.dlq).toBe(first.dlq);
    expect(result.current.services).toBe(first.services);
    await first.dlq.replay('d1');
    await first.dlq.discard('d2');
    await first.services.reset('mail');
    expect(sent).toEqual(['POST /admin/dlq/d1/replay', 'POST /admin/dlq/d2/discard', 'POST /admin/services/mail/reset']);
  });

  it('an action goes through the shared client as configured when it is called, not when it rendered', async () => {
    answering({});
    const { result } = renderHook(() => useDlqActions());
    const later = answering({});
    await result.current.replay('d1');
    expect(later).toEqual(['POST /admin/dlq/d1/replay']);
  });
});
