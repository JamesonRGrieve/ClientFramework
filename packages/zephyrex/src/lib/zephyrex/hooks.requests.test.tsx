// SPDX-License-Identifier: AGPL-3.0-or-later
// What the shared hooks cost when a page, its header and its sidebar each read them, as the shell
// does: one request per route and one render per region for the data, under SWR's own deduping
// (TestWrapper turns deduping off, so this renders its own root). A hook that starts refetching,
// or fans a change out to every reader, fails here.
import { act, fireEvent, render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { useNotifications, useProviders, useRole, useSelectedTeam, useServerExtensions, useTeams, useUser } from './hooks';
import { useList } from './useList';
import { ZephyrexApp } from './index';
import { withSession } from '@/testing/session';
import { testConfig } from '@/testing/TestWrapper';

const HTTP_OK = 200;
/** Long enough for every request to answer and every render to commit, inside SWR's 2 s dedupe. */
const SETTLE_MS = 300;
/** The first render, then one commit when the data lands. */
const MAX_RENDERS = 2;
const TEAM = { id: 't1', name: 'Engines', description: null, created_at: '2026-01-01T00:00:00', updated_at: null };

const ROUTES = new Map<string, object>([
  ['/v1/user', { user: { id: 'u1', email: 'ada@example.com' } }],
  ['/v1/team', { teams: [TEAM] }],
  ['/v1/team/t1/user', { user_teams: [{ user_id: 'u1', team_id: 't1', role_id: 'r1' }] }],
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
});
