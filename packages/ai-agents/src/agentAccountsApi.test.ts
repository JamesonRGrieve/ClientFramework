// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { loaded, TestWrapper, testConfig } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import {
  accountTitle,
  connectAccount,
  useAgentAccounts,
  useDisconnectAccount,
  useOutsideAccounts,
} from './agentAccountsApi';
import {
  ACCOUNTS_AGENT,
  ACCOUNTS_VERSION,
  accountHandlers,
  accountsFixture,
  ALREADY,
  HOME_MAIL,
  WORK_DRIVE,
  WORK_MAIL,
} from './agentAccounts.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const CONNECTION = 'connection-work';

describe('the agent accounts API', () => {
  let store = accountsFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    store = accountsFixture();
    const recorded = recordingFetch(accountHandlers(store));
    vi.stubGlobal('fetch', vi.fn(recorded.fetch));
    calls = recorded.calls;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the agent’s connections and the user’s own outside accounts', async () => {
    const connected = await loaded(() => useAgentAccounts(ACCOUNTS_AGENT));
    expect(connected.map(({ id }) => id)).toEqual([CONNECTION]);
    await expect(loaded(() => useAgentAccounts('helper'))).resolves.toEqual([]);
    const mine = await loaded(() => useOutsideAccounts());
    expect(mine.map(({ id }) => id)).toEqual([WORK_MAIL, HOME_MAIL, WORK_DRIVE]);
  });

  it('connects an account, taking its provider from the server, and removes a connection guarded by it as loaded', async () => {
    await expect(connectAccount(client, ACCOUNTS_AGENT, HOME_MAIL)).resolves.toMatchObject({
      identity_id: HOME_MAIL,
      provider: 'google',
    });
    await expect(connectAccount(client, ACCOUNTS_AGENT, HOME_MAIL)).rejects.toThrow(ALREADY);
    const disconnect = renderHook(() => useDisconnectAccount(ACCOUNTS_AGENT), { wrapper: TestWrapper }).result;
    await expect(disconnect.current.save(rowOf(store.connections, CONNECTION), {})).resolves.toBe(true);
    expect(store.connections.map(({ identity_id: identityId }) => identityId)).toEqual([HOME_MAIL]);
    const body = JSON.stringify({ agent_account: { agent_id: ACCOUNTS_AGENT, identity_id: HOME_MAIL } });
    expect(writesOf(calls)).toEqual([
      ['POST', '/v1/agent-account', body, null],
      ['POST', '/v1/agent-account', body, null],
      ['DELETE', `/v1/agent-account/${CONNECTION}`, undefined, `"${ACCOUNTS_VERSION}"`],
    ]);
  });

  it('names an account by its provider and the address or name it gave', () => {
    expect(accountTitle({ provider: 'google', email: 'ada@work.example' })).toBe('Google: ada@work.example');
    expect(accountTitle({ provider: 'github', email: null, display_name: 'Ada' })).toBe('Github: Ada');
    expect(accountTitle({ provider: 'oidc' })).toBe('Oidc');
  });
});
