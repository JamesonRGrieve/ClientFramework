// SPDX-License-Identifier: AGPL-3.0-or-later
// What the shared hooks cost when a page, its header and its sidebar each read them, as the shell
// does: one request per route and one render per region for the data, under SWR's own deduping
// (TestWrapper turns deduping off, so this renders its own root). A hook that starts refetching,
// or fans a change out to every reader, fails here.
import { act, fireEvent, render, type RenderResult } from '@testing-library/react';
import { type ReactElement, type ReactNode, useState } from 'react';
import { SWRConfig, type SWRConfiguration } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { DEFAULT_BUILT_IN_ROLES } from './builtInRoles';
import { useNotifications, useProviders, useRole, useSelectedTeam, useServerExtensions, useTeams, useUser } from './hooks';
import { useList } from './useList';
import { ZephyrexApp } from './index';
import { withSession } from '@/testing/session';
import { testConfig } from '@/testing/TestWrapper';

const HTTP_OK = 200;
/** Long enough for every request to answer and every render to commit, inside SWR's 2 s dedupe. */
const SETTLE_MS = 300;
const OTHER_BASE = 'http://localhost:1997';
/** The first render, then one commit when the data lands. */
const MAX_RENDERS = 2;
const TEAM = { id: 't1', name: 'Engines', description: null, created_at: '2026-01-01T00:00:00', updated_at: null };

const ROUTES = new Map<string, object>([
  ['/v1/user', { user: { id: 'u1', email: 'ada@example.com' } }],
  ['/v1/team', { teams: [TEAM] }],
  ['/v1/team/t1/user', { user_teams: [{ user_id: 'u1', team_id: 't1', role_id: 'r1' }] }],
  ['/v1/role/public/built-in', { roles: DEFAULT_BUILT_IN_ROLES }],
  ['/v1/extension', { extensions: [] }],
  ['/v1/provider', { providers: [] }],
  ['/v1/user-notifications', { user_notifications: [] }],
  ['/v1/notifications', { notifications: [] }],
  ['/v1/chain', { chains: [{ id: 'c1', name: 'Alpha' }], pagination: { has_more: false, next_cursor: null } }],
]);

const renders = new Map<string, number>();
const asked = new Map<string, number>();

const ChainSchema = z.object({ id: z.string(), name: z.string() });

/** What a shell region reads: the user, teams, the role, extensions and the inbox. */
function Region({ name }: { name: string }): ReactElement {
  renders.set(name, (renders.get(name) ?? 0) + 1);
  useUser();
  useTeams();
  useSelectedTeam();
  useRole('t1');
  useServerExtensions();
  useNotifications();
  return <span>{name}</span>;
}

/** The page: a region's reads, plus providers and one list that two of its parts read alike. */
function Page(): ReactElement {
  renders.set('page', (renders.get('page') ?? 0) + 1);
  useProviders();
  useList('/v1/chain', 'chains', ChainSchema, { params: { agent_id: 'a1' } });
  useList('/v1/chain', 'chains', ChainSchema, { params: { agent_id: 'a1' } });
  return <Region name='page-body' />;
}

function Shell({ children }: { children: ReactNode }): ReactElement {
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <ZephyrexApp config={testConfig}>{children}</ZephyrexApp>
    </SWRConfig>
  );
}

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, SETTLE_MS);
    });
  });
};

const pause = async (ms: number): Promise<void> => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms + SETTLE_MS);
    });
  });
};

/** SWR's windows, shortened so the cases past them run quickly; the behaviour is the same. */
const QUICK = { dedupingInterval: 200, focusThrottleInterval: 400 };

function QuickShell({ children }: { children: ReactNode }): ReactElement {
  return (
    <SWRConfig value={{ provider: () => new Map(), ...QUICK }}>
      <ZephyrexApp config={testConfig}>{children}</ZephyrexApp>
    </SWRConfig>
  );
}

/** The routes a region reads (the page adds /v1/provider and the list). */
const REGION_ROUTES = [
  '/v1/user',
  '/v1/team',
  '/v1/team/t1/user',
  '/v1/role/public/built-in',
  '/v1/extension',
  '/v1/user-notifications',
  '/v1/notifications',
];

/** Prints what a case cost, for the record of what was measured. */
const probe = (phase: string, view: RenderResult): void => {
  expect(view.container).toBeInTheDocument();
  console.info(`PROBE ${JSON.stringify({ phase, asked: Object.fromEntries(asked), renders: Object.fromEntries(renders) })}`);
};

describe('the shared hooks, read by every region of a page', () => {
  let signOut: () => void;

  beforeEach(() => {
    signOut = withSession();
    renders.clear();
    asked.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const path = new URL(url).pathname;
        asked.set(path, (asked.get(path) ?? 0) + 1);
        return Promise.resolve(new Response(JSON.stringify(ROUTES.get(path) ?? {}), { status: HTTP_OK }));
      }),
    );
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('ask each route once, render each region at most twice, and ask nothing on a focus within 2 s', async () => {
    const view = render(
      <Shell>
        <Region name='header' />
        <Region name='sidebar' />
        <Page />
      </Shell>,
    );
    await settle();
    expect(view.getByText('page-body')).toBeInTheDocument();
    // Measured 2026-12-07 on 58137: every route once, header, sidebar and page-body 2, page 1.
    expect(Object.fromEntries(asked)).toEqual(Object.fromEntries([...ROUTES.keys()].map((path) => [path, 1])));
    expect([...renders.keys()].toSorted()).toEqual(['header', 'page', 'page-body', 'sidebar']);
    expect(Math.max(...renders.values())).toBeLessThanOrEqual(MAX_RENDERS);

    renders.clear();
    asked.clear();
    fireEvent.focus(window);
    await settle();
    expect(Object.fromEntries(asked)).toEqual({});
    expect(Object.fromEntries(renders)).toEqual({});
  });

  it('ask a late region’s routes once each, past the dedupe window, without re-rendering the others', async () => {
    const view = render(
      <QuickShell>
        <Region name='header' />
        <Page />
      </QuickShell>,
    );
    await settle();
    await pause(QUICK.dedupingInterval);
    renders.clear();
    asked.clear();
    // A route change: a new region mounts over the cached entries, and SWR revalidates them.
    view.rerender(
      <QuickShell>
        <Region name='header' />
        <Page />
        <Region name='late' />
      </QuickShell>,
    );
    await settle();
    probe('late region', view);
    expect(Object.fromEntries(asked)).toEqual(Object.fromEntries(REGION_ROUTES.map((path) => [path, 1])));
    // Measured 2026-12-07 on 58137: the late region renders once, on cached data; the others once
    // only because the test hands down new elements, and not again when the same data lands.
    expect(Object.fromEntries(renders)).toEqual({ header: 1, page: 1, 'page-body': 1, late: 1 });
  });

  it('ask every route once on a focus past the throttle, and re-render nothing when the data is the same', async () => {
    const view = render(
      <QuickShell>
        <Region name='header' />
        <Region name='sidebar' />
        <Page />
      </QuickShell>,
    );
    await settle();
    await pause(QUICK.focusThrottleInterval);
    renders.clear();
    asked.clear();
    fireEvent.focus(window);
    await settle();
    probe('focus past throttle', view);
    expect(Object.fromEntries(asked)).toEqual(Object.fromEntries([...ROUTES.keys()].map((path) => [path, 1])));
    expect(Object.fromEntries(renders)).toEqual({});
  });

  describe('when the app’s config is handed down again', () => {
    /** The hooks that read only the client: none of them reads the config itself. */
    function DataRegion({ name }: { name: string }): ReactElement {
      renders.set(name, (renders.get(name) ?? 0) + 1);
      useUser();
      useTeams();
      useRole('t1');
      useNotifications();
      return <span>{name}</span>;
    }
    const regions = (
      <>
        <Region name='header' />
        <DataRegion name='data' />
        <Page />
      </>
    );
    // One SWR value for every render: a new one would re-render every useSWR reader by itself.
    const OWN_CACHE: SWRConfiguration = { provider: () => new Map() };
    /** A layout that builds its config inline: each button hands down a new object. */
    function Root(): ReactElement {
      const [config, setConfig] = useState(testConfig);
      return (
        <SWRConfig value={OWN_CACHE}>
          <button
            type='button'
            onClick={() => {
              setConfig({ ...testConfig });
            }}
          >
            same
          </button>
          <button
            type='button'
            onClick={() => {
              setConfig({ ...testConfig, server: { baseUrl: OTHER_BASE } });
            }}
          >
            moved
          </button>
          <ZephyrexApp config={config}>{regions}</ZephyrexApp>
        </SWRConfig>
      );
    }
    const handDown = async (name: string): Promise<RenderResult> => {
      const view = render(<Root />);
      await settle();
      renders.clear();
      asked.clear();
      fireEvent.click(view.getByRole('button', { name }));
      await settle();
      probe(`config handed down: ${name}`, view);
      return view;
    };

    it('ask nothing, and re-render no region, when it is equal', async () => {
      await handDown('same');
      expect(Object.fromEntries(asked)).toEqual({});
      // The client, and whether the app has accounts, sit on a context of their own, made once per
      // base URL; no hook here reads the config itself. Measured 2026-12-07 on 58137 before that
      // context: header, data, page and page-body rendered once each.
      expect(Object.fromEntries(renders)).toEqual({});
    });

    it('re-render the data hooks, and read every route again, when the base URL moves', async () => {
      await handDown('moved');
      // The new client renders them once, and the new server's answers once more.
      expect(renders.get('data')).toBe(MAX_RENDERS);
      expect(renders.get('page')).toBeLessThanOrEqual(MAX_RENDERS);
      // Every read is cached under its full URL, so a new server's answers replace the old one's.
      expect(Object.fromEntries(asked)).toEqual(Object.fromEntries([...ROUTES.keys()].map((path) => [path, 1])));
    });
  });
});
