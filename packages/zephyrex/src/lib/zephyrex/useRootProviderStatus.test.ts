// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { ROOT_PROVIDER_STATUS_PATH, rootProviderStatusQuery, useRootProviderStatus } from './useRootProviderStatus';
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
const HTTP_FORBIDDEN = 403;

describe('useRootProviderStatus', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the status from the configured server’s root provider endpoint', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      Promise.resolve(
        url.endsWith(ROOT_PROVIDER_STATUS_PATH)
          ? new Response(JSON.stringify({ providers: [] }), { status: HTTP_OK })
          : new Response('{}', { status: HTTP_OK }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useRootProviderStatus(), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual({ providers: [] });
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(`${testConfig.server.baseUrl}${ROOT_PROVIDER_STATUS_PATH}`);
  });

  it('asks only for what the options name', () => {
    expect(rootProviderStatusQuery({})).toEqual({});
    expect(rootProviderStatusQuery({ health: false })).toEqual({});
    expect(rootProviderStatusQuery({ extension: 'secret_vault', health: true })).toEqual({
      extension: 'secret_vault',
      health: 'true',
    });
  });

  it('reads one extension’s providers with their health checks', async () => {
    const vault = {
      providers: [
        { provider: 'env', extension: 'secret_vault', configured: true, settings: [], health: { status: 'ok', detail: '' } },
      ],
    };
    const fetchMock = vi.fn(async (url: string) =>
      Promise.resolve(
        new Response(JSON.stringify(url.includes(ROOT_PROVIDER_STATUS_PATH) ? vault : {}), { status: HTTP_OK }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useRootProviderStatus({ extension: 'secret_vault', health: true }), {
      wrapper: TestWrapper,
    });
    await waitFor(() => {
      expect(result.current.data).toEqual(vault);
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      `${testConfig.server.baseUrl}${ROOT_PROVIDER_STATUS_PATH}?extension=secret_vault&health=true`,
    );
  });

  it('reads a provider that is not configured, and fails loudly on a status it does not know', async () => {
    const entry = (status: string): object => ({
      provider: 'aws_secrets_manager',
      extension: 'secret_vault',
      configured: false,
      settings: [],
      health: { status, detail: '' },
    });
    const serveHealth = (status: string): void => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          Promise.resolve(
            new Response(JSON.stringify(url.includes(ROOT_PROVIDER_STATUS_PATH) ? { providers: [entry(status)] } : {}), {
              status: HTTP_OK,
            }),
          ),
        ),
      );
    };

    serveHealth('not_configured');
    const known = renderHook(() => useRootProviderStatus({ health: true }), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(known.result.current.data?.providers[0]?.health?.status).toBe('not_configured');
    });
    known.unmount();

    serveHealth('paused');
    const unknown = renderHook(() => useRootProviderStatus({ extension: 'other', health: true }), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(unknown.result.current.error).toBeDefined();
    });
    expect(unknown.result.current.data).toBeUndefined();
  });

  it('surfaces the server’s refusal as a 403 ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{"detail":"Root only"}', { status: HTTP_FORBIDDEN }))),
    );
    const { result } = renderHook(() => useRootProviderStatus(), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(ApiError);
    });
    expect(result.current.error).toMatchObject({ status: HTTP_FORBIDDEN });
  });
});
