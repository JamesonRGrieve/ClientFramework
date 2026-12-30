// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAbilities, useExtensions, useRotationProviderInstances, useRotations } from './useRegistry';
import { configureApiClient } from '@/lib/api/client';
import { withoutSession } from '@/testing/session';

const HTTP_OK = 200;
/** Every list's plural, with no rows. */
const NO_ROWS = { extensions: [], abilities: [], rotations: [], rotation_provider_instances: [] };

const fresh = ({ children }: { children: ReactNode }): ReactNode => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

/** The shared client answers no rows; returns the URLs asked. */
function serving(): string[] {
  const asked: string[] = [];
  configureApiClient({
    fetchImpl: vi.fn<typeof fetch>(async (input) => {
      asked.push(input instanceof Request ? input.url : input.toString());
      return Promise.resolve(
        new Response(JSON.stringify(NO_ROWS), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } }),
      );
    }),
  });
  return asked;
}

describe('the registry hooks', () => {
  let signIn: (() => void) | undefined;

  afterEach(() => {
    signIn?.();
    signIn = undefined;
  });

  it('each reads its registry list', async () => {
    const asked = serving();
    const { result } = renderHook(() => [useExtensions(), useAbilities(), useRotations(), useRotationProviderInstances()], {
      wrapper: fresh,
    });
    await waitFor(() => {
      expect(result.current.every(({ data }) => data !== undefined)).toBe(true);
    });
    expect([...asked].sort()).toEqual(['/v1/ability', '/v1/extension', '/v1/rotation', '/v1/rotation/provider/instance']);
  });

  it('reads soft-deleted rotations under a key of their own, so the plain list is not replaced', async () => {
    const asked = serving();
    const { result } = renderHook(
      () => [useRotations(), useRotations({ includeDeleted: true }), useRotationProviderInstances({ includeDeleted: true })],
      { wrapper: fresh },
    );
    await waitFor(() => {
      expect(result.current.every(({ data }) => data !== undefined)).toBe(true);
    });
    expect([...asked].sort()).toEqual([
      '/v1/rotation',
      '/v1/rotation/provider/instance?include_deleted=true',
      '/v1/rotation?include_deleted=true',
    ]);
  });

  it('asks nothing signed out', async () => {
    signIn = withoutSession();
    const asked = serving();
    renderHook(() => [useExtensions(), useAbilities(), useRotations()], { wrapper: fresh });
    await act(async () => {
      await Promise.resolve();
    });
    expect(asked).toEqual([]);
  });
});
