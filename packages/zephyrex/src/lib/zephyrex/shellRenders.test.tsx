// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How often the shell commits for what a session does: signing in, one write to a list the page
 * shows, a focus revalidation that brings nothing new, a navigation (new page children, on the same path
 * or a new one), and
 * the app's Providers rendering again with the same or an equal config. The shell is mounted as the
 * template's Providers mounts it: the app sidebar (SidebarMain, with NavMain, NavUser and
 * CommandPalette in it) and the context sidebar beside the page, inside ZephyrexApp. The page holds
 * the team switcher, NotificationBell and a list of its own.
 *
 * Each part sits in a React Profiler, so a count is every commit in that part's subtree, whether its
 * parent, its own state or a context it reads set it off. NavMain, NavUser and CommandPalette are
 * counted inside SidebarMain's count, which is the sidebar's total. The counts are printed: they are
 * the benchmark a render change is measured by.
 *
 * The two sidebars' Profilers sit inside them, within any memo they have, and not around the
 * elements Providers creates. A Profiler that Providers renders anew reports a commit each time,
 * even when the memo child inside it renders nothing, so it would count a render the memo skipped.
 */
import { act, render, waitFor } from '@testing-library/react';
import {
  type ComponentType,
  type MemoExoticComponent,
  Profiler as RenderCounter,
  type ReactElement,
  type ReactNode,
  useEffect,
  useState,
} from 'react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type * as CommandPaletteModule from '../../components/appwrapper/src/CommandPalette';
import type * as NavMainModule from '../../components/appwrapper/src/NavMain';
import type * as NavUserModule from '../../components/appwrapper/src/NavUser';
import { SidebarContext } from '../../components/appwrapper/src/SidebarContext';
import type * as SidebarContextModule from '../../components/appwrapper/src/SidebarContext';
import { SidebarMain } from '../../components/appwrapper/src/SidebarMain';
import type * as SidebarMainModule from '../../components/appwrapper/src/SidebarMain';
import { SidebarPage } from '../../components/appwrapper/src/SidebarPage';
import type * as TeamManagementModule from './pages/team/useTeamManagement';
import { NotificationBell } from './components/NotificationBell';
import { useClient } from './hooks';
import { Team } from './pages/team/Team';
import { recordApi } from './recordApi';
import type { ZephyrexConfig } from './types';
import { useList } from './useList';
import { ZephyrexApp } from './ZephyrexApp';
import { testConfig } from '@/testing/TestWrapper';
import { withoutSession } from '@/testing/session';

const shell = vi.hoisted(() => {
  const commits = new Map<string, number>();
  const onRender = (id: string): void => {
    commits.set(id, (commits.get(id) ?? 0) + 1);
  };
  return {
    commits,
    onRender,
    /**
     * The component with its Profiler inside, and inside its memo when it has one (memo gives an
     * object, a component a function), so a render the memo skips counts nothing.
     */
    probeInside: async <P extends object>(
      id: string,
      component: ComponentType<P> | MemoExoticComponent<ComponentType<P>>,
    ): Promise<ComponentType<P>> => {
      const { createElement, memo, Profiler: Probe } = await import('react');
      const isMemo = (c: typeof component): c is MemoExoticComponent<ComponentType<P>> => typeof c === 'object';
      const inner = isMemo(component) ? component.type : component;
      const probed = (props: P): ReactElement => createElement(Probe, { id, onRender }, createElement(inner, props));
      return isMemo(component) ? memo(probed) : probed;
    },
  };
});

vi.mock('../../components/appwrapper/src/SidebarMain', async (importOriginal) => {
  const actual = await importOriginal<typeof SidebarMainModule>();
  return { ...actual, SidebarMain: await shell.probeInside('SidebarMain', actual.SidebarMain) };
});
vi.mock('../../components/appwrapper/src/SidebarContext', async (importOriginal) => {
  const actual = await importOriginal<typeof SidebarContextModule>();
  return { ...actual, SidebarContext: await shell.probeInside('SidebarContext', actual.SidebarContext) };
});

vi.mock('../../components/appwrapper/src/NavMain', async (importOriginal) => {
  const actual = await importOriginal<typeof NavMainModule>();
  const { createElement, Profiler: Probe } = await import('react');
  return {
    ...actual,
    NavMain: () => createElement(Probe, { id: 'NavMain', onRender: shell.onRender }, createElement(actual.NavMain)),
  };
});
vi.mock('../../components/appwrapper/src/NavUser', async (importOriginal) => {
  const actual = await importOriginal<typeof NavUserModule>();
  const { createElement, Profiler: Probe } = await import('react');
  return {
    ...actual,
    NavUser: () => createElement(Probe, { id: 'NavUser', onRender: shell.onRender }, createElement(actual.NavUser)),
  };
});
vi.mock('../../components/appwrapper/src/CommandPalette', async (importOriginal) => {
  const actual = await importOriginal<typeof CommandPaletteModule>();
  const { createElement, Profiler: Probe } = await import('react');
  return {
    ...actual,
    CommandPalette: () =>
      createElement(Probe, { id: 'CommandPalette', onRender: shell.onRender }, createElement(actual.CommandPalette)),
  };
});

// One router, as Next's is: a new object each render would itself re-run the effects that read it.
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };
const params = new URLSearchParams();
/** The current path, read by subscription as Next's usePathname is: a change renders its readers. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { pathname: '/team' };
  return {
    state,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    go: (pathname: string): void => {
      state.pathname = pathname;
      for (const listener of listeners) {
        listener();
      }
    },
  };
});
vi.mock('next/navigation.js', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useRouter: () => router,
    usePathname: () => useSyncExternalStore(nav.subscribe, () => nav.state.pathname),
    useSearchParams: () => params,
  };
});

// Team's own body and its Rename item, told apart by the hooks only each calls: the Profiler around
// Team counts both, so these show which of them a commit rendered.
vi.mock('./pages/team/useTeamManagement', async (importOriginal) => {
  const actual = await importOriginal<typeof TeamManagementModule>();
  return {
    ...actual,
    useTeamActions: (...args: Parameters<typeof actual.useTeamActions>) => {
      shell.onRender('Team body');
      return actual.useTeamActions(...args);
    },
    useTeamAccess: (...args: Parameters<typeof actual.useTeamAccess>) => {
      shell.onRender('Team access');
      return actual.useTeamAccess(...args);
    },
  };
});

/** The parts whose commits add up to the shell's total. */
const PARTS = ['SidebarMain', 'SidebarContext', 'Team', 'NotificationBell'] as const;
/** Parts inside SidebarMain, printed for where its commits come from. */
const INSIDE_SIDEBAR = ['NavMain', 'NavUser', 'CommandPalette'] as const;
const SERVER = testConfig.server.baseUrl;
const WIDGET_PATH = '/v1/widget';
const ALPHA = '11111111-1111-1111-1111-111111111111';
const BETA = '22222222-2222-2222-2222-222222222222';
const ME = '33333333-3333-3333-3333-333333333333';
const CREATED = '2026-12-01T00:00:00';
/** Long enough for every read a change set off to have answered and committed. */
const SETTLE_MS = 100;

const json = (body: object): Response =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

/** The answers a signed-in shell reads, by path; anything else answers an empty object. */
function answer(url: string, init?: RequestInit): Response {
  const path = url.replace(SERVER, '').split('?')[0] ?? '';
  if (path === '/v1/user') {
    return json({ user: { id: ME, email: 'ada@example.com' } });
  }
  if (path === '/v1/team') {
    return json({
      teams: [
        { id: ALPHA, name: 'Alpha', description: null },
        { id: BETA, name: 'Beta', description: null },
      ],
    });
  }
  if (path.endsWith('/user')) {
    return json({
      user_teams: [
        {
          id: 'm1',
          user_id: ME,
          team_id: ALPHA,
          role_id: 'r-admin',
          user: { id: ME, email: 'ada@example.com' },
          role: { id: 'r-admin', name: 'admin' },
        },
      ],
    });
  }
  if (path === '/v1/role') {
    return json({ roles: [{ id: 'r-admin', name: 'admin', parent_id: null, team_id: null }] });
  }
  if (path === '/v1/user-notifications') {
    return json({ user_notifications: [] });
  }
  if (path === '/v1/notifications') {
    return json({ notifications: [] });
  }
  if (path === '/v1/extension') {
    return json({ extensions: [] });
  }
  if (path === WIDGET_PATH) {
    return init?.method === 'POST'
      ? json({ widget: { id: 'w2', name: 'Two', created_at: CREATED, updated_at: CREATED } })
      : json({ widgets: [{ id: 'w1', name: 'One', created_at: CREATED, updated_at: CREATED }] });
  }
  return json({});
}

const WidgetSchema = z.object({ id: z.string(), name: z.string(), created_at: z.string(), updated_at: z.string() });
type Widget = z.infer<typeof WidgetSchema>;
const widgets = recordApi<Widget>({ endpoint: WIDGET_PATH, resource: 'widget', schema: WidgetSchema });

/** What the page shows: a list of its own, and a way to write to it as a form would. */
const page = { write: async (): Promise<void> => Promise.resolve() };
function WidgetPage(): ReactElement {
  const client = useClient();
  const list = useList(WIDGET_PATH, 'widgets', WidgetSchema);
  useEffect(() => {
    page.write = async () => {
      await widgets.create(client, { name: 'Two' });
    };
  }, [client]);
  return (
    <ul aria-label='Widgets'>
      {list.data?.map((widget) => (
        <li key={widget.id}>{widget.name}</li>
      ))}
    </ul>
  );
}

/** The app's own SWR settings: a cache per mount, and focus revalidating every time. One object, as an app's would be. */
const SWR_SETTINGS = { provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0 };

const parent = { bump: (): void => undefined };
/**
 * The template's Providers: ZephyrexApp with the app sidebar and the context sidebar beside the page
 * it was given. `parent.bump` renders it again, handing ZephyrexApp the config `configFor` gives.
 */
function Providers({ configFor, children }: { configFor: () => ZephyrexConfig; children: ReactNode }): ReactElement {
  const [, setCount] = useState(0);
  useEffect(() => {
    parent.bump = () => setCount((count) => count + 1);
  }, []);
  return (
    <SWRConfig value={SWR_SETTINGS}>
      <ZephyrexApp config={configFor()}>
        <SidebarMain side='left' />
        {children}
        <SidebarContext side='right' />
      </ZephyrexApp>
    </SWRConfig>
  );
}

/** The team page: the switcher, the bell, and a list the page reads. */
function TeamScreen(): ReactNode {
  return (
    <SidebarPage title=''>
      <RenderCounter id='Team' onRender={shell.onRender}>
        <Team teamId={ALPHA} />
      </RenderCounter>
      <RenderCounter id='NotificationBell' onRender={shell.onRender}>
        <NotificationBell />
      </RenderCounter>
      <WidgetPage />
    </SidebarPage>
  );
}

const sameConfig = (): ZephyrexConfig => testConfig;
const equalConfig = (): ZephyrexConfig => ({ ...testConfig, app: { ...testConfig.app }, server: { ...testConfig.server } });

/** Lets every read a change set off answer and commit. */
const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, SETTLE_MS);
    });
  });
};

/** Team's own body and its Rename item, inside Team's count. */
const INSIDE_TEAM = ['Team body', 'Team access'] as const;
type Part = (typeof PARTS)[number] | (typeof INSIDE_SIDEBAR)[number] | (typeof INSIDE_TEAM)[number];

/**
 * The most commits each part may make in each scenario: today's counts, so a change that renders more
 * fails here. A change that renders less lowers its budgets in the same commit.
 */
const BUDGETS = {
  'first load, signed in': {
    SidebarMain: 4,
    SidebarContext: 1,
    Team: 5,
    NotificationBell: 2,
    // The third is the scroll area holding the menu taking its viewport's measure once, on mount (Radix
    // ScrollArea keeps it in state); the entries inside are the same elements and do not render again.
    NavMain: 3,
    NavUser: 4,
    CommandPalette: 2,
    // Team's own body renders twice (mount, teams); the user, membership and roles reads render only
    // its Rename item, where they used to render all of Team.
    'Team body': 2,
    'Team access': 3,
  },
  'sign-in': { SidebarMain: 5, SidebarContext: 1, Team: 5, NotificationBell: 2, 'Team body': 2, 'Team access': 4 },
  'one list write': { SidebarMain: 0, SidebarContext: 0, Team: 0, NotificationBell: 0 },
  // NavUser reads isLoading, not isValidating: a revalidation that brings nothing new renders nothing.
  'focus revalidate': { SidebarMain: 0, SidebarContext: 0, Team: 0, NotificationBell: 0, NavUser: 0 },
  'navigation, same path': { SidebarMain: 1, SidebarContext: 0, Team: 1, NotificationBell: 1 },
  'navigation, new path': { SidebarMain: 1, SidebarContext: 1, Team: 1, NotificationBell: 1 },
  'Providers render, same config': { SidebarMain: 1, SidebarContext: 0, Team: 0, NotificationBell: 0 },
  'Providers render, equal config': { SidebarMain: 1, SidebarContext: 0, Team: 0, NotificationBell: 0 },
} satisfies Record<string, Partial<Record<Part, number>>>;
type Scenario = keyof typeof BUDGETS;

/**
 * Each part's commits since the counts were last cleared, printed (the benchmark every run records),
 * and the parts over the scenario's budgets, each as "part count/budget": a test expects none.
 */
const overBudget = (scenario: Scenario): string[] => {
  const count = (part: string): number => shell.commits.get(part) ?? 0;
  const listed = (parts: readonly string[]): string => parts.map((part) => `${part} ${String(count(part))}`).join(', ');
  const total = PARTS.reduce((sum, part) => sum + count(part), 0);
  console.warn(
    `[shell-renders] ${scenario}: ${listed(PARTS)}; total ${String(total)} ` +
      `(in SidebarMain: ${listed(INSIDE_SIDEBAR)}; in Team: ${listed(INSIDE_TEAM)})`,
  );
  const budgets: Partial<Record<Part, number>> = BUDGETS[scenario];
  // Each count against its budget, so a drop shows and the next commit can lower the budget.
  const against = Object.entries(budgets).map(([part, budget]) => `${part} ${String(count(part))}/${String(budget)}`);
  console.warn(`[shell-budgets] ${scenario}: ${against.join(', ')}`);
  return Object.entries(budgets)
    .filter(([part, budget]) => count(part) > budget)
    .map(([part, budget]) => `${part} ${String(count(part))}/${String(budget)}`);
};

/** The shell mounted and settled, signed in, with the counts printed and cleared. */
const mounted = async (configFor: () => ZephyrexConfig = sameConfig): Promise<ReturnType<typeof render>> => {
  const view = render(<Providers configFor={configFor}>{<TeamScreen />}</Providers>);
  await waitFor(() => expect(view.getByRole('combobox')).toHaveValue(ALPHA));
  await settle();
  expect(overBudget('first load, signed in')).toEqual([]);
  // Every part mounted, or the counts measure nothing.
  for (const part of [...PARTS, ...INSIDE_SIDEBAR, ...INSIDE_TEAM]) {
    expect(shell.commits.get(part), `${part} mounted`).toBeGreaterThan(0);
  }
  shell.commits.clear();
  return view;
};

describe('the shell’s commits', () => {
  beforeEach(() => {
    shell.commits.clear();
    nav.state.pathname = '/team';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | string, init?: RequestInit) => Promise.resolve(answer(String(input), init))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('signing in: the page renders anew once there is a session', async () => {
    const signIn = withoutSession();
    const view = render(<Providers configFor={sameConfig}>{<TeamScreen />}</Providers>);
    await settle();
    // Signed out, the app sidebar offers to sign in.
    expect(view.getByText('Sign in')).toBeInTheDocument();
    shell.commits.clear();
    signIn();
    // The page renders anew from the top, as the navigation after signing in renders it.
    view.rerender(<Providers configFor={sameConfig}>{<TeamScreen />}</Providers>);
    await waitFor(() => expect(view.getByRole('combobox')).toHaveValue(ALPHA));
    await settle();
    expect(shell.commits.get('Team body')).toBeGreaterThan(0);
    // And signed in on the same path, it no longer does: a sidebar that skips this render (a memo
    // with nothing to tell it the session changed) would go on offering it.
    expect(view.queryByText('Sign in')).not.toBeInTheDocument();
    expect(overBudget('sign-in')).toEqual([]);
  });

  it('one write to a list the page shows', async () => {
    const view = await mounted();
    await act(async () => {
      await page.write();
    });
    await waitFor(() => expect(view.getByRole('list', { name: 'Widgets' })).toHaveTextContent('Two'));
    await settle();
    expect(overBudget('one list write')).toEqual([]);
  });

  it('a focus revalidation that brings nothing new', async () => {
    await mounted();
    const asked = vi.mocked(fetch).mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(asked);
    expect(overBudget('focus revalidate')).toEqual([]);
  });

  it('a navigation that keeps the path: Providers renders with the next page', async () => {
    const view = await mounted();
    view.rerender(<Providers configFor={sameConfig}>{<TeamScreen />}</Providers>);
    await settle();
    expect(overBudget('navigation, same path')).toEqual([]);
  });

  it('a navigation to a new path: the path changes, and Providers renders with the next page', async () => {
    const view = await mounted();
    act(() => {
      nav.go(`/team/${BETA}`);
      view.rerender(<Providers configFor={sameConfig}>{<TeamScreen />}</Providers>);
    });
    await settle();
    expect(overBudget('navigation, new path')).toEqual([]);
  });

  it('Providers renders again with the same config object', async () => {
    await mounted();
    act(() => {
      parent.bump();
    });
    await settle();
    expect(overBudget('Providers render, same config')).toEqual([]);
  });

  it('Providers renders again with an equal config built anew', async () => {
    await mounted(equalConfig);
    act(() => {
      parent.bump();
    });
    await settle();
    expect(overBudget('Providers render, equal config')).toEqual([]);
  });
});
