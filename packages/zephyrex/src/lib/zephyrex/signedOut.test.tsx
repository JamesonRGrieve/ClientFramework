// SPDX-License-Identifier: AGPL-3.0-or-later
// A signed-out visitor's page asks the API for nothing a session protects: every read hook of the
// section waits for a session (or an app without accounts), and only a route marked public asks.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { z } from 'zod';
import { useApi } from '../../hooks/api/useApi';
import { useLiveness } from '../../hooks/api/useHealth';
import {
  useMayAsk,
  useNotifications,
  useProviders,
  useRole,
  useServerExtensions,
  useTeam,
  useTeams,
  useUser,
} from './hooks';
import { useTeamMembers, useRoles } from './pages/team/useTeamManagement';
import { useProfile } from './pages/user/account/useProfile';
import { useProviderSettingCatalogue } from './providerSettings';
import { useProviderExtensionLinks, useProviderInstanceDetail, useProviderInstances } from './useProviderInstances';
import { useList } from './useList';
import { useRootProviderStatus } from './useRootProviderStatus';
import { useEntitlement } from './useEntitlement';
import { useSdks } from './useSdks';
import { useSearch } from './useSearch';
import { withoutSession, withSession } from '@/testing/session';
import { TestWrapper, wrapperWith } from '@/testing/TestWrapper';

const HTTP_OK = 200;
/** Long enough for any request a hook would send to have been sent. */
const SETTLE_MS = 100;
const Row = z.object({ id: z.string() });

/** Every protected read in the section, each as a page would call it. */
const READS: [string, () => object][] = [
  ['useUser', () => useUser()],
  ['useRole', () => useRole('t1')],
  ['useTeams', () => useTeams()],
  ['useTeam', () => useTeam('t1')],
  ['useServerExtensions', () => useServerExtensions()],
  ['useProviders', () => useProviders()],
  ['useNotifications', () => useNotifications()],
  ['useList', () => useList('/v1/chain', 'chains', Row)],
  ['useApi', () => useApi('v1/extension', async (client) => client.get('/v1/extension'))],
  ['useRootProviderStatus', () => useRootProviderStatus()],
  ['useSdks', () => useSdks()],
  ['useProviderExtensionLinks', () => useProviderExtensionLinks()],
  ['useProviderInstances', () => useProviderInstances()],
  ['useProviderInstanceDetail', () => useProviderInstanceDetail('i1')],
  ['useProviderSettingCatalogue', () => useProviderSettingCatalogue('p1')],
  ['useTeamMembers', () => useTeamMembers('t1')],
  ['useRoles', () => useRoles()],
  ['useProfile', () => useProfile()],
  ['useEntitlement', () => useEntitlement()],
];

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, SETTLE_MS);
    });
  });
};

describe('a signed-out page', () => {
  let fetchMock: Mock<typeof fetch>;
  // The setup starts every test signed in; these are a visitor's page.
  let signIn: () => void = () => undefined;

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>(async () => Promise.resolve(new Response('{}', { status: HTTP_OK })));
    vi.stubGlobal('fetch', fetchMock);
    signIn = withoutSession();
  });

  afterEach(() => {
    signIn();
    vi.unstubAllGlobals();
  });

  it.each(READS)('asks nothing through %s', async (_name, read) => {
    renderHook(read, { wrapper: TestWrapper });
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks nothing through a search, however long the query', async () => {
    const { result } = renderHook(
      () => useSearch({ path: '/v1/team', entity: 'team', plural: 'teams', field: 'name', item: Row }),
      {
        wrapper: TestWrapper,
      },
    );
    act(() => {
      result.current.search('engines');
    });
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still asks a route marked public', async () => {
    renderHook(() => useList('/v1/catalogue', 'items', Row, { public: true }), { wrapper: TestWrapper });
    renderHook(() => useLiveness(), { wrapper: TestWrapper });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('may ask everything in an app without accounts, where nobody signs in', async () => {
    const { result } = renderHook(() => ({ mayAsk: useMayAsk(), user: useUser() }), {
      wrapper: wrapperWith({ auth: { enabled: false } }),
    });
    expect(result.current.mayAsk).toBe(true);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});

describe('a signed-in page', () => {
  it('may ask', () => {
    const signOut = withSession();
    try {
      const { result } = renderHook(() => useMayAsk(), { wrapper: TestWrapper });
      expect(result.current).toBe(true);
    } finally {
      signOut();
    }
  });
});
