// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useMemo } from 'react';
import { type ZephyrexClient, useList } from 'zephyrex';
import { z } from 'zod';
import { AGENT_ENDPOINT } from './agentsApi';

/** The server's API keys (its `auth_api_keys` extension), which issues keys limited to one agent too. */
export const AGENT_KEYS_ENDPOINT = '/v1/auth/api-keys';
/** The server extension that issues keys: without it, no program can ask an agent. */
export const KEYS_EXTENSION = 'auth_api_keys';

const optionalText = z.string().nullable().optional();

/** A key as listed: the server never returns the key itself after issuing it. */
export const AgentKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  created_at: z.string(),
  expires_at: optionalText,
  last_used_at: optionalText,
  is_revoked: z.boolean().optional(),
  // The one record the key reaches, such as agent:<id>; none for a key that does all its user can.
  limited_to: optionalText,
  // The row's version, sent back verbatim as If-Match on a rotate or revoke.
  updated_at: optionalText,
});
export type AgentKey = z.infer<typeof AgentKeySchema>;

/** Issue and rotate answer with the raw key, exactly once. */
const IssuedAgentKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  key: z.string(),
  expires_at: optionalText,
});
export type IssuedAgentKey = z.infer<typeof IssuedAgentKeySchema>;

/** What a key limited to `agentId` names: it asks that agent and signs in nowhere else. */
export const agentLimit = (agentId: string): string => `agent:${agentId}`;

/** Where a program asks the agent, with the key as `X-API-Key` and `{ payload }` as the body. */
export const askPath = (agentId: string): string => `${AGENT_ENDPOINT}/${encodeURIComponent(agentId)}/ask`;

/** The user's live keys limited to `agentId`, from all of the user's keys. */
export function useAgentKeys(agentId: string): {
  keys: AgentKey[] | undefined;
  error: Error | undefined;
  isLoading: boolean;
  mutate: () => Promise<unknown>;
} {
  const { data, error, isLoading, mutate } = useList(AGENT_KEYS_ENDPOINT, 'api_keys', AgentKeySchema);
  const keys = useMemo(
    () => data?.filter((key) => key.limited_to === agentLimit(agentId) && key.is_revoked !== true),
    [data, agentId],
  );
  return { keys, error, isLoading, mutate: async () => mutate() };
}

/** Issues a key that asks `agentId` only, as the signed-in user; it ends at `expiresAt` if given. */
export const issueAgentKey = async (
  client: ZephyrexClient,
  agentId: string,
  name: string,
  expiresAt: string | undefined,
): Promise<IssuedAgentKey> =>
  IssuedAgentKeySchema.parse(
    await client.post(`${AGENT_KEYS_ENDPOINT}/issue`, {
      name,
      limited_to: agentLimit(agentId),
      ...(expiresAt === undefined ? {} : { expires_at: expiresAt }),
    }),
  );

/** A new key in place of `seen`, still limited to its agent; refused (412) if it changed meanwhile. */
export const rotateAgentKey = async (client: ZephyrexClient, seen: AgentKey): Promise<IssuedAgentKey> =>
  IssuedAgentKeySchema.parse(await client.postGuarded(`${AGENT_KEYS_ENDPOINT}/rotate`, { key_id: seen.id }, seen));

/** Revokes `seen` as read; refused (412) if it changed meanwhile. */
export const revokeAgentKey = async (client: ZephyrexClient, seen: AgentKey): Promise<void> => {
  await client.delete(`${AGENT_KEYS_ENDPOINT}/${encodeURIComponent(seen.id)}`, seen);
};
