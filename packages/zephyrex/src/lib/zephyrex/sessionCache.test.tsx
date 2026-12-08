// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * One account's answers never reach the next. Signing out is a client-side navigation, not a page
 * load, so the request cache outlives it: these sign A in, load A's teams, then hand the browser to B
 * (signed out first, or switched in another tab) and record every frame B's page renders. Nothing
 * renders the app again from outside: the session notice alone (sessionSignal) carries each change.
 */
import { CSRF_COOKIE } from '@zephyrex/auth';
import { act, render, waitFor } from '@testing-library/react';
import { deleteCookie, getCookie, setCookie } from 'cookies-next/client';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTeams } from './hooks';
import { sessionCache } from './sessionCache';
import { notifySessionChanged } from './sessionSignal';
import { ZephyrexApp } from './ZephyrexApp';
import { testConfig } from '@/testing/TestWrapper';

vi.mock('next/navigation.js', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/team',
  useSearchParams: () => new URLSearchParams(),
}));

const SERVER = testConfig.server.baseUrl;
const COOKIE_PATH = { path: '/' };
const A = 'csrf-ada';
const B = 'csrf-bea';
const ADA_TEAM = 'Ada’s team';
const BEA_TEAM = 'Bea’s team';
const TEAM_OF = new Map([
  [A, ADA_TEAM],
  [B, BEA_TEAM],
]);

/** What each frame showed, in order. */
let shown: string[];

function TeamNames(): ReactElement {
  const { data } = useTeams();
  const names = (data ?? []).map((team) => team.name).join(',');
  shown.push(names);
  return <p data-testid='teams'>{names}</p>;
}

const app = (): ReactElement => (
  <ZephyrexApp config={testConfig}>
    <TeamNames />
  </ZephyrexApp>
);

const signInAs = (token: string): void => {
  setCookie(CSRF_COOKIE, token, COOKIE_PATH);
};
const signOut = (): void => {
  deleteCookie(CSRF_COOKIE, COOKIE_PATH);
};

/**
 * This tab signs in or out, as @zephyrex/auth does: the cookie changes and the notice goes out. No
 * test here renders the app again from outside: the notice alone must reach SessionScope.
 */
const inThisTab = (change: () => void): void => {
  act(() => {
    change();
    notifySessionChanged();
  });
};

/** Another tab signs in or out: this one hears nothing until it is looked at again. */
const inAnotherTab = (change: () => void): void => {
  change();
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

/** The teams the session the request was sent with may see, answered when `held` (if any) settles. */
let held: Promise<void> | null;

beforeEach(() => {
  shown = [];
  held = null;
  signInAs(A);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string) => {
      // Who asked is fixed when the request leaves, as the browser attaches the cookie then.
      const asker = String(getCookie(CSRF_COOKIE) ?? '');
      if (String(input).replace(SERVER, '').split('?')[0] === '/v1/team') {
        await held;
        const name = TEAM_OF.get(asker);
        return new Response(JSON.stringify({ teams: name === undefined ? [] : [{ id: asker, name }] }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A signed in, A's teams shown, then the record cleared: what follows is what B sees. */
const asAda = async (): Promise<ReturnType<typeof render>> => {
  const view = render(app());
  await waitFor(() => expect(view.getByTestId('teams')).toHaveTextContent(ADA_TEAM));
  shown = [];
  return view;
};

describe('the request cache across accounts', () => {
  it('B, signing in after A signed out, never sees A’s teams', async () => {
    const view = await asAda();
    inThisTab(signOut);
    inThisTab(() => {
      signInAs(B);
    });
    await waitFor(() => expect(view.getByTestId('teams')).toHaveTextContent(BEA_TEAM));
    expect(shown.some((one) => one.includes(ADA_TEAM))).toBe(false);
  });

  it('signing out drops A’s answers at once: a frame signed out shows none', async () => {
    const view = await asAda();
    inThisTab(signOut);
    expect(view.getByTestId('teams')).toHaveTextContent('');
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((one) => one === '')).toBe(true);
  });

  it('B, switched in from another tab with no sign-out seen here, never sees A’s teams', async () => {
    const view = await asAda();
    inAnotherTab(() => {
      signInAs(B);
    });
    await waitFor(() => expect(view.getByTestId('teams')).toHaveTextContent(BEA_TEAM));
    expect(shown.some((one) => one.includes(ADA_TEAM))).toBe(false);
  });

  it('an answer A asked for, landing after B signed in, is not shown to B', async () => {
    let release: () => void = () => undefined;
    held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const view = render(app());
    // A's request is in flight, held.
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    inThisTab(signOut);
    inThisTab(() => {
      signInAs(B);
      held = null;
    });
    await act(async () => {
      release();
      await Promise.resolve();
    });
    await waitFor(() => expect(view.getByTestId('teams')).toHaveTextContent(BEA_TEAM));
    expect(shown.some((one) => one.includes(ADA_TEAM))).toBe(false);
  });

  it('a token refresh for the same account keeps the cache', () => {
    // The CSRF cookie is set only at sign-in (server SessionCookies.set_session_cookies, from
    // issue_browser_session): an unchanged cookie is the same session, and its answers stay.
    const cache = sessionCache();
    cache.set('k', { data: 'kept' });
    signInAs(A);
    expect(cache.get('k')).toEqual({ data: 'kept' });
  });

  it('a cache refuses another account’s reads and writes', () => {
    const cache = sessionCache();
    cache.set('k', { data: 'ada' });
    signInAs(B);
    expect(cache.get('k')).toBeUndefined();
    cache.set('k', { data: 'late answer for ada' });
    signInAs(A);
    expect(cache.get('k')).toEqual({ data: 'ada' });
  });
});
