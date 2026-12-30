// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Render and connection budgets for the shell's providers and data hooks: how often a consumer
 * re-renders, or a socket reopens, when nothing it reads has changed. Each count is logged, so a
 * run records the before and after of a change.
 */
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import useSWR from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RateLimitError } from './client';
import { useMarkNotificationRead } from './hooks';
import { useManagementTabs } from './ManagementTabRegistry';
import { useOnline } from './useOnline';
import { useSubscription } from './useSubscription';
import { useZephyrexConfig, ZephyrexProvider } from './ZephyrexProvider';
import { ZephyrexApp, type ZephyrexConfig } from '@/lib/zephyrex';
import { useDlqActions, useServiceActions } from '@/hooks/api/useAdmin';
import { useDeprecations } from '@/hooks/api/useDeprecations';
import { useExtensions } from '@/hooks/api/useRegistry';
import { testConfig } from '@/testing/TestWrapper';
import { withSession } from '@/testing/session';

// These hooks read what a session protects: a signed-out page asks nothing (signedOut.test).
let signOut: () => void = () => undefined;
beforeEach(() => {
  signOut = withSession();
});
afterEach(() => {
  signOut();
});

const RATE_LIMIT_MS = 5000;
const TICKS = 6;
const TICK_MS = 500;
const RERENDERS = 5;

const budget = (name: string, count: number): number => {
  // The count is the benchmark: printed so every run records it.
  console.warn(`[render-budget] ${name}: ${String(count)}`);
  return count;
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ZephyrexApp while rate limited', () => {
  it('does not re-render SWR consumers on each countdown tick', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const consumerRendered = vi.fn();
    function Consumer(): null {
      consumerRendered();
      useSWR(null);
      return null;
    }
    function Limited(): null {
      useSWR('limited', async () => Promise.reject(new RateLimitError(RATE_LIMIT_MS, '')));
      return null;
    }
    const consumer = <Consumer />;
    render(
      <ZephyrexApp config={testConfig}>
        <Limited />
        {consumer}
      </ZephyrexApp>,
    );
    await waitFor(() => expect(document.body.textContent).toMatch(/too many requests/i));
    const before = consumerRendered.mock.calls.length;
    // One act per tick: a browser renders each tick on its own, while one act would batch them all.
    for (let tick = 0; tick < TICKS; tick += 1) {
      // eslint-disable-next-line no-await-in-loop -- each tick must render before the next fires
      await act(async () => {
        await vi.advanceTimersByTimeAsync(TICK_MS);
      });
    }
    const renders = consumerRendered.mock.calls.length - before;
    expect(budget('SWR consumer renders over 6 rate-limit ticks', renders)).toBe(0);
  });
});

describe('ZephyrexApp re-rendered with the same config', () => {
  it('does not re-render context consumers', () => {
    const configRendered = vi.fn();
    const tabsRendered = vi.fn();
    function ConfigReader(): null {
      configRendered();
      useZephyrexConfig();
      return null;
    }
    function TabsReader(): null {
      tabsRendered();
      useManagementTabs();
      return null;
    }
    const readers = (
      <>
        <ConfigReader />
        <TabsReader />
      </>
    );
    const control = { bump: (): void => undefined };
    function Parent({ children }: { children: ReactNode }): ReactElement {
      const [, setCount] = useState(0);
      useEffect(() => {
        control.bump = () => setCount((count) => count + 1);
      }, []);
      return <ZephyrexApp config={testConfig}>{children}</ZephyrexApp>;
    }
    render(<Parent>{readers}</Parent>);
    const before = { config: configRendered.mock.calls.length, tabs: tabsRendered.mock.calls.length };
    for (let i = 0; i < RERENDERS; i += 1) {
      act(() => control.bump());
    }
    const config = configRendered.mock.calls.length - before.config;
    const tabs = tabsRendered.mock.calls.length - before.tabs;
    expect(budget('useZephyrexConfig reader renders over 5 parent renders', config)).toBe(0);
    expect(budget('useManagementTabs reader renders over 5 parent renders', tabs)).toBe(0);
  });
});

class FakeSocket {
  static opened = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    FakeSocket.opened += 1;
  }
  send(): void {
    // Nothing reads what the hook sends here.
  }
  close(): void {
    // Closing has nothing to release.
  }
}

describe('useSubscription', () => {
  it('keeps one socket while the caller re-renders with inline variables and callbacks', () => {
    FakeSocket.opened = 0;
    vi.stubGlobal('WebSocket', FakeSocket);
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <ZephyrexProvider config={testConfig}>{children}</ZephyrexProvider>
    );
    const { rerender } = renderHook(
      () => useSubscription({ query: 'subscription { x }', variables: { id: '1' }, onData: () => undefined }),
      { wrapper },
    );
    for (let i = 0; i < RERENDERS; i += 1) {
      rerender();
    }
    expect(budget('sockets opened over 6 renders', FakeSocket.opened)).toBe(1);
  });
});

function OnlineProbe(): ReactElement {
  return <p>{useOnline() ? 'online' : 'offline'}</p>;
}

describe('useOnline', () => {
  it('hydrates an offline browser without a mismatch', async () => {
    const html = renderToString(<OnlineProbe />);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const container = document.createElement('div');
    container.innerHTML = html;
    const onRecoverableError = vi.fn();
    await act(async () => {
      hydrateRoot(container, <OnlineProbe />, { onRecoverableError });
      await Promise.resolve();
    });
    expect(budget('hydration errors for an offline browser', onRecoverableError.mock.calls.length)).toBe(0);
    expect(container.textContent).toBe('offline');
  });
});

describe('registry hooks after useDeprecations wires the shared client', () => {
  it('reports a deprecated route the registry hooks call', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Promise.resolve(
          new Response(JSON.stringify({ extensions: [] }), {
            headers: { 'content-type': 'application/json', deprecation: 'true' },
          }),
        ),
      ),
    );
    const config: ZephyrexConfig = testConfig;
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <ZephyrexApp config={config}>{children}</ZephyrexApp>
    );
    const { result } = renderHook(() => ({ notices: useDeprecations().notices, extensions: useExtensions().data }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.extensions).toBeDefined());
    expect(budget('deprecation notices seen from a registry hook', result.current.notices.length)).toBe(1);
  });
});

describe('action hooks', () => {
  it('return the same functions on every render', () => {
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <ZephyrexApp config={testConfig}>{children}</ZephyrexApp>
    );
    const { result, rerender } = renderHook(
      () => ({
        markRead: useMarkNotificationRead(),
        dismiss: useDeprecations().dismiss,
        dlq: useDlqActions(),
        services: useServiceActions(),
      }),
      { wrapper },
    );
    const first = result.current;
    rerender();
    const changed = [
      first.markRead !== result.current.markRead,
      first.dismiss !== result.current.dismiss,
      first.dlq !== result.current.dlq,
      first.services !== result.current.services,
    ].filter(Boolean).length;
    expect(budget('action references changed by one re-render (of 4)', changed)).toBe(0);
  });
});
