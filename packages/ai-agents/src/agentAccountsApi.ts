// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import { type GuardedSave, recordApi, useClient, useGuardedSave, useList, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const AGENT_ACCOUNT_ENDPOINT = '/v1/agent-account';
/** The user's own accounts at identity providers (oauth_consumer), which an agent of theirs may be given. */
export const OUTSIDE_ACCOUNT_ENDPOINT = '/v1/auth/oauth/identity';
/** The server extension the outside accounts come from: without it, the server refuses a connection (409). */
export const OUTSIDE_ACCOUNTS_EXTENSION = 'oauth_consumer';

const optionalText = z.string().nullable().optional();

/**
 * An outside account connected to an agent. At the account's provider the agent then uses only the
 * accounts connected to it; at any other provider, its user's last signed in with, as without one.
 * `provider` is the server's to say, and stays when the account is unlinked: the agent keeps off its
 * user's other accounts there until the connection is removed.
 */
export const AgentAccountSchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  identity_id: z.string(),
  provider: z.string(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type AgentAccount = z.infer<typeof AgentAccountSchema>;

/** One of the signed-in user's accounts at an identity provider; the server never returns its tokens. */
export const OutsideAccountSchema = z.object({
  id: z.string(),
  provider: z.string(),
  email: optionalText,
  display_name: optionalText,
  /** While paused nothing may use its tokens, the agents it is connected to included. */
  paused: z.boolean().optional(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type OutsideAccount = z.infer<typeof OutsideAccountSchema>;

const connections = recordApi<AgentAccount, { agent_id: string; identity_id: string }, Record<string, never>>({
  endpoint: AGENT_ACCOUNT_ENDPOINT,
  resource: 'agent_account',
  schema: AgentAccountSchema,
});

/** The outside accounts connected to the agent, in the order connected. */
export const useAgentAccounts = (agentId: string): SWRResponse<AgentAccount[], Error, undefined> =>
  useList<AgentAccount>(AGENT_ACCOUNT_ENDPOINT, 'agent_accounts', AgentAccountSchema, {
    params: { agent_id: agentId },
    sort: (a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''),
  });

/** The signed-in user's own outside accounts (the server names the list after its model, OAuthIdentity). */
export const useOutsideAccounts = (): SWRResponse<OutsideAccount[], Error, undefined> =>
  useList<OutsideAccount>(OUTSIDE_ACCOUNT_ENDPOINT, 'o_auth_identities', OutsideAccountSchema);

/** How an account reads: its provider, and the address or name the provider gave. */
export const accountTitle = ({ provider, email, display_name: name }: Omit<OutsideAccount, 'id'>): string => {
  const who = email ?? name ?? '';
  const where = provider.charAt(0).toUpperCase() + provider.slice(1);
  return who === '' ? where : `${where}: ${who}`;
};

/** Connects one of the user's own outside accounts to their agent. */
export async function connectAccount(client: ZephyrexClient, agentId: string, identityId: string): Promise<AgentAccount> {
  return connections.create(client, { agent_id: agentId, identity_id: identityId });
}

/**
 * Removing a connection (`save(connection, {})`), guarded by it as loaded; the agent's connections
 * are read again after. With none left at a provider, the agent uses its user's account there again.
 */
export function useDisconnectAccount(agentId: string): GuardedSave<AgentAccount> {
  const client = useClient();
  const { mutate } = useAgentAccounts(agentId);
  const remove = useCallback(
    async (seen: AgentAccount): Promise<void> => {
      await connections.remove(client, seen);
      await mutate();
    },
    [client, mutate],
  );
  return useGuardedSave(remove, AgentAccountSchema);
}
