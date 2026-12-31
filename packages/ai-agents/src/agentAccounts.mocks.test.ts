// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import { ACCOUNTS_AGENT, ACCOUNTS_VERSION, accountHandlers, accountsFixture, HOME_MAIL } from './agentAccounts.mocks';

const BASE = 'http://mock.test';
const HTTP_NOT_FOUND = 404;
const HTTP_PRECONDITION_REQUIRED = 428;
const HTTP_NO_CONTENT = 204;

describe('the agent accounts mock server', () => {
  it('lists the extensions, the user’s accounts and an agent’s connections', async () => {
    const answer = fetchFrom(accountHandlers());
    await expect((await answer(`${BASE}/v1/extension`)).text()).resolves.toContain('oauth_consumer');
    await expect((await answer(`${BASE}/v1/auth/oauth/identity`)).text()).resolves.toContain(HOME_MAIL);
    const theirs = await (await answer(`${BASE}/v1/agent-account?agent_id=${ACCOUNTS_AGENT}`)).text();
    expect(theirs).toContain('connection-work');
    const none = await (await answer(`${BASE}/v1/agent-account?agent_id=helper`)).text();
    expect(none).toBe(JSON.stringify({ agent_accounts: [] }));
  });

  it('refuses an account that is not the user’s, and a removal without the version seen', async () => {
    const store = accountsFixture();
    const answer = fetchFrom(accountHandlers(store));
    const refused = await answer(`${BASE}/v1/agent-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent_account: { agent_id: ACCOUNTS_AGENT, identity_id: 'identity-of-someone' } }),
    });
    expect(refused.status).toBe(HTTP_NOT_FOUND);
    const unguarded = await answer(`${BASE}/v1/agent-account/connection-work`, { method: 'DELETE' });
    expect(unguarded.status).toBe(HTTP_PRECONDITION_REQUIRED);
    const removed = await answer(`${BASE}/v1/agent-account/connection-work`, {
      method: 'DELETE',
      headers: { 'If-Match': `"${ACCOUNTS_VERSION}"` },
    });
    expect(removed.status).toBe(HTTP_NO_CONTENT);
    expect(store.connections).toEqual([]);
  });
});
