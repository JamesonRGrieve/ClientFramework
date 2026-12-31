// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import { type GuardedSave, recordApi, useClient, useGuardedSave, useList, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const AGENT_MODEL_ENDPOINT = '/v1/provider_instance_agent';

const optionalText = z.string().nullable().optional();

/**
 * A provider instance linked to one agent. Enabled, a pin: an agent with any pins thinks only on
 * them, in the order pinned, instead of its rotation. Not enabled, the instance is switched off for
 * that agent alone, which never thinks on it, its rotation's included.
 */
export const AgentModelSchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  provider_instance_id: z.string(),
  enabled: z.boolean(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type AgentModel = z.infer<typeof AgentModelSchema>;

/** How an agent uses one model: as its rotation says (no link), pinned, or switched off for it. */
export type ModelUse = 'rotation' | 'pinned' | 'off';

type AgentModelChanges = { enabled: boolean };

const links = recordApi<AgentModel, { agent_id: string; provider_instance_id: string; enabled: boolean }, AgentModelChanges>(
  { endpoint: AGENT_MODEL_ENDPOINT, resource: 'provider_instance_agent', schema: AgentModelSchema },
);

/** The agent's links to models, in the order linked (the server's order of pins). */
export const useAgentModels = (agentId: string): SWRResponse<AgentModel[], Error, undefined> =>
  useList(AGENT_MODEL_ENDPOINT, 'provider_instance_agents', AgentModelSchema, {
    params: { agent_id: agentId },
    sort: (a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''),
  });

/**
 * How the agent uses a model, read from its links to it: none, as its rotation says. The server
 * keeps no rule against two links to one model (two tabs), and one off among them wins.
 */
export const modelUse = (linksToIt: readonly AgentModel[]): ModelUse => {
  if (linksToIt.length === 0) {
    return 'rotation';
  }
  return linksToIt.some(({ enabled }) => !enabled) ? 'off' : 'pinned';
};

/** Pins a model to the agent (`enabled`), or switches it off for the agent, where it has no link yet. */
export async function linkAgentModel(
  client: ZephyrexClient,
  agentId: string,
  instanceId: string,
  enabled: boolean,
): Promise<AgentModel> {
  return links.create(client, { agent_id: agentId, provider_instance_id: instanceId, enabled });
}

/**
 * Turning a link between a pin and off (`update.save(link, { enabled })`), and removing it, which
 * puts the model back as the agent's rotation says (`remove.save(link, {})`); each guarded by the
 * link as loaded. The agent's links are read again after each.
 */
export function useAgentModelActions(agentId: string): {
  update: GuardedSave<AgentModel>;
  remove: GuardedSave<AgentModel>;
} {
  const client = useClient();
  const { mutate } = useAgentModels(agentId);
  const update = useCallback(
    async (seen: AgentModel, changes: Partial<AgentModel>): Promise<void> => {
      await links.update(client, seen, { enabled: changes.enabled ?? seen.enabled });
      await mutate();
    },
    [client, mutate],
  );
  const remove = useCallback(
    async (seen: AgentModel): Promise<void> => {
      await links.remove(client, seen);
      await mutate();
    },
    [client, mutate],
  );
  return { update: useGuardedSave(update, AgentModelSchema), remove: useGuardedSave(remove, AgentModelSchema) };
}
