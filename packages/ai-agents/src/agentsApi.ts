// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  ApiError,
  type GuardedSave,
  type RecordApi,
  type RecordRow,
  recordApi,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { z } from 'zod';

export const AGENT_ENDPOINT = '/v1/agent';
export const AGENT_ABILITY_ENDPOINT = '/v1/agent-ability';
export const AGENT_MEMORY_ENDPOINT = '/v1/agent-memory';
export const AGENT_CONTEXT_PROMPT_ENDPOINT = '/v1/agent_context_prompt';
export const ABILITY_ENDPOINT = '/v1/ability';
export const ROTATION_ENDPOINT = '/v1/rotation';
export const CONVERSATION_AGENT_ENDPOINT = '/v1/conversation_agent';

const HTTP_NOT_FOUND = 404;

const optionalText = z.string().nullable().optional();
/** The row's version, sent back verbatim as If-Match on every change. */
const versioned = { created_at: optionalText, updated_at: optionalText };

/** An agent: a container of configuration and memories that takes turns. Its owner and team never change. */
export const AgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  favourite: z.boolean(),
  /** The rotation of model instances it thinks with, unless it has pins; with neither, its turns fail. */
  rotation_id: optionalText,
  image_url: optionalText,
  user_id: optionalText,
  team_id: optionalText,
  /**
   * True for an agent loaded from a file and its clones (server 9d8412df and later; missing before).
   * Agents loaded before the server kept it say false, so false proves nothing.
   */
  imported: z.boolean().optional(),
  ...versioned,
});
export type Agent = z.infer<typeof AgentSchema>;

/** An ability the server offers, which an agent may be granted. */
export const AbilitySchema = z.object({
  id: z.string(),
  name: z.string(),
  friendly_name: optionalText,
  description: optionalText,
  extension_id: z.string(),
  /** A meta ability: about the extension itself rather than a tool. */
  meta: z.boolean().optional(),
});
export type Ability = z.infer<typeof AbilitySchema>;

/** A named rotation of model instances an agent can think with. */
export const RotationSchema = z.object({ id: z.string(), name: z.string() });
export type Rotation = z.infer<typeof RotationSchema>;

/** An agent's grant of an ability: it may use only the abilities granted and enabled. */
export const AgentAbilitySchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  ability_id: z.string(),
  enabled: z.boolean(),
  ...versioned,
});
export type AgentAbility = z.infer<typeof AgentAbilitySchema>;

/** A keyed working memory, put into every turn's prompt; a key is the agent's once. */
export const ShortTermMemorySchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  key: z.string(),
  content: z.string(),
  ...versioned,
});
export type ShortTermMemory = z.infer<typeof ShortTermMemorySchema>;

/** A prompt whose text is put into each of the agent's turns, in the order linked. */
export const AgentContextPromptSchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  prompt_id: z.string(),
  ...versioned,
});
export type AgentContextPrompt = z.infer<typeof AgentContextPromptSchema>;

/** How an agent's answers in one conversation may sound, as the server names them; none leaves them as they are. */
export const RESPONSE_STYLES = ['short', 'detailed', 'simple', 'formal'] as const;
export type ResponseStyle = (typeof RESPONSE_STYLES)[number];

/** The agent's seat in a conversation: whether it takes part, whether it answers every message, and how it sounds there. */
export const ConversationSeatSchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  conversation_id: z.string(),
  active: z.boolean(),
  auto_respond: z.boolean(),
  response_style: z.enum(RESPONSE_STYLES).nullable().optional(),
  // A prompt of one's own whose text follows the style's, or none.
  prompt_id: z.string().nullable().optional(),
  ...versioned,
});
export type ConversationSeat = z.infer<typeof ConversationSeatSchema>;

const AgentEnvelopeSchema = z.object({ agent: AgentSchema });

/** What a change to an agent may send: its name, whether it is a favourite, its rotation and image. */
type AgentChanges = Partial<Pick<Agent, 'name' | 'favourite' | 'rotation_id' | 'image_url'>>;

const agentRecords = recordApi<Agent, NewAgent, AgentChanges>({
  endpoint: AGENT_ENDPOINT,
  resource: 'agent',
  schema: AgentSchema,
});
/** A grant is made for an agent and an ability; a change turns it on or off. */
const grants = recordApi<
  AgentAbility,
  { agent_id: string; ability_id: string; enabled: boolean },
  Partial<Pick<AgentAbility, 'enabled'>>
>({ endpoint: AGENT_ABILITY_ENDPOINT, resource: 'agent_ability', schema: AgentAbilitySchema });
/** A working memory is made for an agent; a change sends its key or its content. */
const memories = recordApi<
  ShortTermMemory,
  { agent_id: string; key: string; content: string },
  Partial<Pick<ShortTermMemory, 'key' | 'content'>>
>({ endpoint: AGENT_MEMORY_ENDPOINT, resource: 'agent_memory', schema: ShortTermMemorySchema });
/** A context prompt link is made and removed, never changed. */
const contextPrompts = recordApi<AgentContextPrompt, { agent_id: string; prompt_id: string }>({
  endpoint: AGENT_CONTEXT_PROMPT_ENDPOINT,
  resource: 'agent_context_prompt',
  schema: AgentContextPromptSchema,
});
/** A seat is made for an agent in a conversation; a change turns it, or its answering, on or off, or sets how it sounds and its own style prompt. */
const seats = recordApi<
  ConversationSeat,
  { agent_id: string; conversation_id: string; active: boolean; auto_respond: boolean },
  Partial<Pick<ConversationSeat, 'active' | 'auto_respond' | 'response_style' | 'prompt_id'>>
>({ endpoint: CONVERSATION_AGENT_ENDPOINT, resource: 'conversation_agent', schema: ConversationSeatSchema });

/** Favourites first, then by name. */
const byFavouriteThenName = (a: Agent, b: Agent): number =>
  Number(b.favourite) - Number(a.favourite) || a.name.localeCompare(b.name);

/** The agents the user can see, favourites first. */
export function useAgents(): SWRResponse<Agent[], Error, undefined> {
  return useList(AGENT_ENDPOINT, 'agents', AgentSchema, { sort: byFavouriteThenName });
}

/** One agent, or `null` when it doesn't exist or isn't the user's to see (the server answers 404 for both). */
export function useAgent(id: string): SWRResponse<Agent | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<Agent | null>(useProtectedKey(agentRecords.path(id)), async () => {
    try {
      return AgentEnvelopeSchema.parse(await client.get(agentRecords.path(id))).agent;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/** Every ability the server offers, by name. */
export function useAbilities(): SWRResponse<Ability[], Error, undefined> {
  return useList(ABILITY_ENDPOINT, 'abilities', AbilitySchema, { sort: (a, b) => a.name.localeCompare(b.name) });
}

/** The rotations the user can see, by name. */
export function useRotations(): SWRResponse<Rotation[], Error, undefined> {
  return useList(ROTATION_ENDPOINT, 'rotations', RotationSchema, { sort: (a, b) => a.name.localeCompare(b.name) });
}

/** Rows of `endpoint` (listed under `key`) belonging to agent `agentId`. */
function useAgentRows<T>(
  endpoint: string,
  key: string,
  schema: z.ZodType<T>,
  agentId: string,
): SWRResponse<T[], Error, undefined> {
  return useList(endpoint, key, schema, { params: { agent_id: agentId } });
}

/** The agent's ability grants. */
export const useAgentAbilities = (agentId: string): SWRResponse<AgentAbility[], Error, undefined> =>
  useAgentRows(AGENT_ABILITY_ENDPOINT, 'agent_abilities', AgentAbilitySchema, agentId);

/** The agent's working memory. */
export const useShortTermMemories = (agentId: string): SWRResponse<ShortTermMemory[], Error, undefined> =>
  useAgentRows(AGENT_MEMORY_ENDPOINT, 'agent_memories', ShortTermMemorySchema, agentId);

/** The agent's context prompts. */
export const useAgentContextPrompts = (agentId: string): SWRResponse<AgentContextPrompt[], Error, undefined> =>
  useAgentRows(AGENT_CONTEXT_PROMPT_ENDPOINT, 'agent_context_prompts', AgentContextPromptSchema, agentId);

/** Which seats a list holds: one agent's, in every conversation; or one conversation's, of every agent. */
export type SeatsOf = { agent_id: string } | { conversation_id: string };

/** The seats `of` names. */
const useSeats = (of: SeatsOf): SWRResponse<ConversationSeat[], Error, undefined> =>
  useList(CONVERSATION_AGENT_ENDPOINT, 'conversation_agents', ConversationSeatSchema, { params: of });

/** The conversations the agent takes part in. */
export const useConversationSeats = (agentId: string): SWRResponse<ConversationSeat[], Error, undefined> =>
  useSeats({ agent_id: agentId });

/** The agents seated in a conversation, of those the user may see. */
export const useConversationAgents = (conversationId: string): SWRResponse<ConversationSeat[], Error, undefined> =>
  useSeats({ conversation_id: conversationId });

/** Seats the agent in a conversation, answering every message there when `autoRespond`. */
export async function seatInConversation(
  client: ZephyrexClient,
  agentId: string,
  conversationId: string,
  autoRespond: boolean,
): Promise<void> {
  await seats.create(client, {
    agent_id: agentId,
    conversation_id: conversationId,
    active: true,
    auto_respond: autoRespond,
  });
}

/** What a new agent is made from. A type, not an interface: it is sent as a JSON body, whose type needs an index signature. */
export type NewAgent = {
  name: string;
  rotation_id: string | null;
};

/** Makes an agent the user's; resolves to what the server stored. */
export async function createAgent(client: ZephyrexClient, agent: NewAgent): Promise<Agent> {
  return agentRecords.create(client, agent);
}

/** Grants the agent an ability (enabled). */
export async function grantAbility(client: ZephyrexClient, agentId: string, abilityId: string): Promise<void> {
  await grants.create(client, { agent_id: agentId, ability_id: abilityId, enabled: true });
}

/** The most working memories an agent holds, as the server keeps them by default. */
export const MAX_SHORT_TERM_MEMORIES = 64;
/** The longest key a working memory may have. */
export const MAX_MEMORY_KEY_CHARACTERS = 256;
const HTTP_UNPROCESSABLE = 422;

/** Why no more can be added to an agent's working memory that holds `most`. */
export const memoryFull = (most: number): string =>
  `The agent remembers ${String(most)} things, the most it may: forget one first.`;

/** Puts a working memory in the agent's every turn. */
export async function addShortTermMemory(
  client: ZephyrexClient,
  agentId: string,
  key: string,
  content: string,
): Promise<void> {
  try {
    await memories.create(client, { agent_id: agentId, key, content });
  } catch (error) {
    // The server is the authority on its limits: its 422 names them (a full working memory, a key too
    // long), and the words are built from the numbers it names.
    if (error instanceof ApiError && error.status === HTTP_UNPROCESSABLE) {
      const most = /at most (\d+) entries/.exec(error.detail)?.[1];
      if (most !== undefined) {
        throw new Error(memoryFull(Number(most)), { cause: error });
      }
      const longest = /memory key is 1-(\d+) characters/.exec(error.detail)?.[1];
      if (longest !== undefined) {
        throw new Error(`A key is at most ${longest} characters.`, { cause: error });
      }
    }
    throw error;
  }
}

/** Puts a prompt's text in the agent's every turn, after those already linked. */
export async function linkContextPrompt(client: ZephyrexClient, agentId: string, promptId: string): Promise<void> {
  await contextPrompts.create(client, { agent_id: agentId, prompt_id: promptId });
}

export interface AgentActions {
  /** `update.save(agent, changes)`: change it, guarded by it as loaded. */
  update: GuardedSave<Agent>;
  /** `remove.save(agent, {})`: delete it, guarded by it as loaded. */
  remove: GuardedSave<Agent>;
}

/**
 * The writes to agent `id`. The agents listed take each write through themselves; the agent shown
 * is read again after a change.
 */
export function useAgentActions(id: string): AgentActions {
  const client = useClient();
  const { mutate: refreshAgent } = useAgent(id);
  const update = useCallback(
    async (seen: Agent, changes: Partial<Agent>): Promise<void> => {
      await agentRecords.update(client, seen, changes);
      await refreshAgent();
    },
    [client, refreshAgent],
  );
  const remove = useCallback(
    async (seen: Agent): Promise<void> => {
      await agentRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, AgentSchema), remove: useGuardedSave(remove, AgentSchema) };
}

/**
 * Changing and removing the rows of one of an agent's lists through `records`, each guarded by the
 * row as loaded. The list takes each write through itself. `records` takes a change as any part of
 * a row, of which it sends what was given.
 */
function useRowActions<T extends RecordRow>(
  records: RecordApi<T, never, Partial<T>>,
  schema: z.ZodType<T>,
): { update: GuardedSave<T>; remove: GuardedSave<T> } {
  const client = useClient();
  const update = useCallback(
    async (seen: T, changes: Partial<T>): Promise<void> => {
      await records.update(client, seen, changes);
    },
    [client, records],
  );
  const remove = useCallback(
    async (seen: T): Promise<void> => {
      await records.remove(client, seen);
    },
    [client, records],
  );
  return { update: useGuardedSave(update, schema), remove: useGuardedSave(remove, schema) };
}

// Each of the hooks below holds its list mounted (the page's own reads share it), so each write is
// taken through by it.

/** Enabling, disabling and revoking the agent's grants. */
export function useAgentAbilityActions(agentId: string): {
  update: GuardedSave<AgentAbility>;
  remove: GuardedSave<AgentAbility>;
} {
  useAgentAbilities(agentId);
  return useRowActions(grants, AgentAbilitySchema);
}

/** Changing and forgetting the agent's working memories. */
export function useShortTermMemoryActions(agentId: string): {
  update: GuardedSave<ShortTermMemory>;
  remove: GuardedSave<ShortTermMemory>;
} {
  useShortTermMemories(agentId);
  return useRowActions(memories, ShortTermMemorySchema);
}

/** Changing and ending the seats `of` names. */
export function useSeatActions(of: SeatsOf): {
  update: GuardedSave<ConversationSeat>;
  remove: GuardedSave<ConversationSeat>;
} {
  useSeats(of);
  return useRowActions(seats, ConversationSeatSchema);
}

/** Changing and ending the agent's conversation seats. */
export const useConversationSeatActions = (
  agentId: string,
): { update: GuardedSave<ConversationSeat>; remove: GuardedSave<ConversationSeat> } => useSeatActions({ agent_id: agentId });

/** Unlinking the agent's context prompts. */
export function useAgentContextPromptActions(agentId: string): { remove: GuardedSave<AgentContextPrompt> } {
  useAgentContextPrompts(agentId);
  const { remove } = useRowActions(contextPrompts, AgentContextPromptSchema);
  return { remove };
}
