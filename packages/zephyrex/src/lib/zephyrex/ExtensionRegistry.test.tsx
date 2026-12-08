// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useActiveExtensions, useExtensionsProblem } from './ExtensionRegistry';
import { useServerExtensions } from './hooks';
import type { ZephyrexClientExtension } from './types';
import { withoutSession } from '@/testing/session';
import { TestWrapper } from '@/testing/TestWrapper';

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

const answer = (status: number, body: object = {}): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn(async () => Promise.resolve(new Response(JSON.stringify(body), { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const signIn = (): void => {
  document.cookie = 'zx_csrf=csrf-1; path=/';
};

/** Ends the session signIn began. */
const signOut = (): void => {
  document.cookie = 'zx_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
};

/** A client extension with no server half. */
const CLIENT_ONLY = 'client-only';
const WEBHOOKS = 'webhooks';
/** The server's row for its webhooks extension. */
const WEBHOOKS_ROW = { id: 'e1', name: WEBHOOKS };

const EXTENSIONS: ZephyrexClientExtension[] = [
  { name: CLIENT_ONLY },
  { name: WEBHOOKS, serverExtension: WEBHOOKS },
  { name: 'quota', serverExtension: 'quota' },
];

/** The shell of an app without accounts (a lite edition): `auth.enabled: false`. */
function Accountless({ children }: { children: ReactNode }): ReactNode {
  return <TestWrapper config={{ auth: { enabled: false } }}>{children}</TestWrapper>;
}

describe('useServerExtensions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    signOut();
  });

  it('asks nothing of the API without a session', () => {
    // The setup starts every test signed in; this one is a visitor's page.
    withoutSession();
    const fetchMock = answer(HTTP_OK, { extensions: [] });
    const { result } = renderHook(() => useServerExtensions(), { wrapper: TestWrapper });
    expect(result.current.data).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([HTTP_UNAUTHORIZED, HTTP_NOT_FOUND])('reads a %i as no server extensions', async (status) => {
    signIn();
    answer(status);
    const { result } = renderHook(() => useServerExtensions(), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
    expect(result.current.error).toBeUndefined();
  });

  it('asks without a session in an app without accounts, where nobody ever signs in', async () => {
    const fetchMock = answer(HTTP_OK, { extensions: [WEBHOOKS_ROW] });
    const { result } = renderHook(() => useServerExtensions(), { wrapper: Accountless });
    await waitFor(() => {
      expect(result.current.data).toEqual([WEBHOOKS_ROW]);
    });
    expect(fetchMock).toHaveBeenCalled();
  });

  it('reads a lite edition’s empty list as none', async () => {
    answer(HTTP_OK, { extensions: [] });
    const { result } = renderHook(() => useServerExtensions(), { wrapper: Accountless });
    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
  });

  it.each([HTTP_NOT_FOUND, HTTP_UNAUTHORIZED])('keeps the list it loaded when a later read answers %i', async (status) => {
    signIn();
    answer(HTTP_OK, { extensions: [WEBHOOKS_ROW] });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Read in render, as a page reads them: SWR re-renders only for the fields a render read.
    const { result } = renderHook(
      () => {
        const { data, error, mutate } = useServerExtensions();
        return { data, error, mutate };
      },
      { wrapper: TestWrapper },
    );
    await waitFor(() => {
      expect(result.current.data).toEqual([WEBHOOKS_ROW]);
    });
    answer(status);
    await act(async () => {
      await result.current.mutate();
    });
    expect(result.current.data).toEqual([WEBHOOKS_ROW]);
    expect(result.current.error).toMatchObject({ status });
    const warned = warn.mock.calls.some(([line]) => String(line).includes('/v1/extension'));
    expect(warned).toBe(status === HTTP_NOT_FOUND);
    warn.mockRestore();
  });

  it('lists what a signed-in user’s server runs', async () => {
    signIn();
    answer(HTTP_OK, { extensions: [WEBHOOKS_ROW] });
    const { result } = renderHook(() => useServerExtensions(), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual([WEBHOOKS_ROW]);
    });
  });
});

describe('useActiveExtensions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    signOut();
  });

  it('keeps every registered extension while there is no server list to check against', () => {
    // Nothing pops in on the first load: each stays until the server says it doesn't run it.
    const { result } = renderHook(() => useActiveExtensions(EXTENSIONS), { wrapper: TestWrapper });
    expect(result.current.active).toBe(EXTENSIONS);
  });

  it('drops the extensions whose server half the server does not run, once its list is read', async () => {
    signIn();
    answer(HTTP_OK, { extensions: [WEBHOOKS_ROW] });
    const { result } = renderHook(() => useActiveExtensions(EXTENSIONS), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.active.map((ext) => ext.name)).toEqual([CLIENT_ONLY, WEBHOOKS]);
    });
  });

  it('hands back the registered array itself when the server runs all of them', async () => {
    signIn();
    answer(HTTP_OK, { extensions: [WEBHOOKS_ROW, { id: 'e2', name: 'quota' }] });
    const { result } = renderHook(
      () => {
        const { data } = useServerExtensions();
        return { data, active: useActiveExtensions(EXTENSIONS).active };
      },
      { wrapper: TestWrapper },
    );
    await waitFor(() => {
      expect(result.current.data).toHaveLength(2);
    });
    expect(result.current.active).toBe(EXTENSIONS);
  });
});

describe('useExtensionsProblem', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    signOut();
  });

  it('is null once the extensions have loaded, and while there is no session to ask with', async () => {
    withoutSession();
    const signedOut = renderHook(() => useExtensionsProblem(), { wrapper: TestWrapper });
    expect(signedOut.result.current).toBeNull();
    signIn();
    answer(HTTP_OK, { extensions: [WEBHOOKS_ROW] });
    const { result } = renderHook(() => ({ problem: useExtensionsProblem(), read: useServerExtensions() }), {
      wrapper: TestWrapper,
    });
    await waitFor(() => {
      expect(result.current.read.data).toEqual([WEBHOOKS_ROW]);
    });
    expect(result.current.problem).toBeNull();
  });

  it('names a failed read, keeping every extension meanwhile, and its retry settles which ones run', async () => {
    signIn();
    answer(HTTP_SERVER_ERROR, { detail: 'The server is starting' });
    const { result } = renderHook(
      () => ({ problem: useExtensionsProblem(), active: useActiveExtensions(EXTENSIONS).active }),
      { wrapper: TestWrapper },
    );
    await waitFor(() => {
      expect(result.current.problem?.error.message).toBe('The server is starting');
    });
    expect(result.current.active).toBe(EXTENSIONS);
    // The server is up: the retry reads the list, and quota, which it doesn't run, goes.
    answer(HTTP_OK, { extensions: [WEBHOOKS_ROW] });
    await act(async () => {
      await result.current.problem?.retry();
    });
    expect(result.current.problem).toBeNull();
    expect(result.current.active.map((ext) => ext.name)).toEqual([CLIENT_ONLY, WEBHOOKS]);
  });
});
