// SPDX-License-Identifier: AGPL-3.0-or-later
import { renderHook, waitFor } from '@testing-library/react';
import { deleteCookie, setCookie } from 'cookies-next/client';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILT_IN_ROLES_PATH, DEFAULT_BUILT_IN_ROLES } from './builtInRoles';
import { ADMIN_ROLE_ID } from './hooks';
import type { NavItemDefinition } from './types';
import { useNavItems } from './useNavItems';
import { withSession } from '@/testing/session';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

const HTTP_OK = 200;
const BASE = testConfig.server.baseUrl;
const ME = { id: 'u-me', email: 'me@example.com', first_name: 'Me' };
const NAV: NavItemDefinition[] = [
  { title: 'Home', url: '/home' },
  { title: 'Members', url: '/members', role: 'admin' },
];

const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
  <TestWrapper config={{ navItems: NAV }}>{children}</TestWrapper>
);
const urls = (items: readonly NavItemDefinition[]): string[] => items.map((entry) => entry.url);

describe('useNavItems', () => {
  let endSession: () => void = () => undefined;

  beforeEach(() => {
    endSession = withSession();
    setCookie('auth-team', 't1', { path: '/' });
  });

  afterEach(() => {
    endSession();
    deleteCookie('auth-team', { path: '/' });
    vi.unstubAllGlobals();
  });

  it('hides an entry gated on a role until the person’s role in the active team is known to hold it', async () => {
    // The team membership answers only when the test says, so the loading state can be seen.
    const members = Promise.withResolvers<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const path = url.replace(BASE, '');
        if (path === '/v1/team/t1/user') {
          return members.promise;
        }
        const body = path === BUILT_IN_ROLES_PATH ? { roles: DEFAULT_BUILT_IN_ROLES } : { user: ME };
        return Promise.resolve(new Response(JSON.stringify(body), { status: HTTP_OK }));
      }),
    );
    const { result } = renderHook(() => useNavItems(), { wrapper });
    // While the role loads, the gated entry stays hidden rather than flashing up.
    expect(urls(result.current)).toEqual(['/home']);
    members.resolve(
      new Response(JSON.stringify({ user_teams: [{ user_id: ME.id, team_id: 't1', role_id: ADMIN_ROLE_ID }] }), {
        status: HTTP_OK,
      }),
    );
    await waitFor(() => {
      expect(urls(result.current)).toEqual(['/home', '/members']);
    });
  });
});
