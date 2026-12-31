// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory server for an agent's outside accounts, for the package's tests and stories (never
// compiled into dist): the extensions it runs (oauth_consumer among them), the signed-in user and
// their accounts at identity providers, and the agents' connections to them as a REST table, each
// removal held to the row's version. As the server does, a connection takes its provider from the
// account, and is refused for an account of someone else (404) or one connected already (409).
import { http, HttpResponse, type RequestHandler } from 'msw';
import { notFound, refuseStale, serverExtensions, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  AGENT_ACCOUNT_ENDPOINT,
  type AgentAccount,
  OUTSIDE_ACCOUNT_ENDPOINT,
  OUTSIDE_ACCOUNTS_EXTENSION,
  type OutsideAccount,
} from './agentAccountsApi';

export const ACCOUNTS_ME = 'u-me';
export const ACCOUNTS_AGENT = 'scribe';
export const ACCOUNTS_VERSION = '2026-12-31T09:00:00.000001';
export const WORK_MAIL = 'identity-work';
export const HOME_MAIL = 'identity-home';
export const WORK_DRIVE = 'identity-drive';
export const ALREADY = 'The account is connected to the agent already';

export interface AccountsStore {
  /** The signed-in user's accounts at identity providers. */
  accounts: OutsideAccount[];
  connections: AgentAccount[];
}

const account = (id: string, provider: string, email: string, paused = false): OutsideAccount => ({
  id,
  provider,
  email,
  display_name: null,
  paused,
  created_at: ACCOUNTS_VERSION,
  updated_at: ACCOUNTS_VERSION,
});

/** The user's work and home Google accounts and a paused Microsoft one; the agent is given the work Google one. */
export const accountsFixture = (): AccountsStore => ({
  accounts: [
    account(WORK_MAIL, 'google', 'ada@work.example'),
    account(HOME_MAIL, 'google', 'ada@home.example'),
    account(WORK_DRIVE, 'microsoft', 'ada@contoso.example', true),
  ],
  connections: [
    {
      id: 'connection-work',
      agent_id: ACCOUNTS_AGENT,
      identity_id: WORK_MAIL,
      provider: 'google',
      created_at: ACCOUNTS_VERSION,
      updated_at: ACCOUNTS_VERSION,
    },
  ],
});

const ConnectBody = z.object({ agent_account: z.object({ agent_id: z.string(), identity_id: z.string() }) });
const HTTP_CREATED = 201;
const HTTP_CONFLICT = 409;
const HTTP_NOT_FOUND = 404;
const HTTP_NO_CONTENT = 204;

/** The mock server over `store`. */
export function accountHandlers(store: AccountsStore = accountsFixture()): RequestHandler[] {
  let made = 0;
  return [
    serverExtensions(OUTSIDE_ACCOUNTS_EXTENSION),
    http.get('*/v1/user', () => HttpResponse.json({ user: { id: ACCOUNTS_ME, email: 'ada@example.com' } })),
    http.get(`*${OUTSIDE_ACCOUNT_ENDPOINT}`, () => HttpResponse.json({ o_auth_identities: store.accounts })),
    http.get(`*${AGENT_ACCOUNT_ENDPOINT}`, ({ request }) => {
      const agentId = new URL(request.url).searchParams.get('agent_id');
      return HttpResponse.json({
        agent_accounts: store.connections.filter((row) => agentId === null || row.agent_id === agentId),
      });
    }),
    http.post(`*${AGENT_ACCOUNT_ENDPOINT}`, async ({ request }) => {
      const { agent_id: agentId, identity_id: identityId } = ConnectBody.parse(await request.json()).agent_account;
      const found = store.accounts.find(({ id }) => id === identityId);
      if (found === undefined) {
        return HttpResponse.json({ detail: 'Account not found' }, { status: HTTP_NOT_FOUND });
      }
      if (store.connections.some((held) => held.agent_id === agentId && held.identity_id === identityId)) {
        return HttpResponse.json({ detail: ALREADY }, { status: HTTP_CONFLICT });
      }
      made += 1;
      const row: AgentAccount = {
        id: `agent_account-${String(made)}`,
        agent_id: agentId,
        identity_id: identityId,
        provider: found.provider,
        created_at: versionStamp(),
        updated_at: null,
      };
      store.connections.push(row);
      return HttpResponse.json({ agent_account: row }, { status: HTTP_CREATED });
    }),
    http.delete(`*${AGENT_ACCOUNT_ENDPOINT}/:id`, ({ params: { id }, request }) => {
      const found = store.connections.find((row) => row.id === id);
      if (found === undefined) {
        return notFound();
      }
      const stale = refuseStale(request, found);
      if (stale !== null) {
        return stale;
      }
      store.connections = store.connections.filter((row) => row.id !== id);
      return new HttpResponse(null, { status: HTTP_NO_CONTENT });
    }),
  ];
}
