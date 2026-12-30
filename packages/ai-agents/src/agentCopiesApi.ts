// SPDX-License-Identifier: AGPL-3.0-or-later
// Copies of an agent (AGInterface#187): a clone of one the user can see, its file to save, and a new
// agent loaded from such a file. The new agent is always the user's own; nothing is overwritten.

import { ApiError, type JsonValue, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';
import { AGENT_ENDPOINT, type Agent, AgentSchema } from './agentsApi';

const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

/** A tool by the names its extension gives it. Text written by whoever made the file: shown, never run. */
const AgentToolSchema = z.object({ extension: z.string(), name: z.string() });

/** What a new agent doesn't have of the one it was made from. */
const LeftOutSchema = z.object({
  /** Of a clone, those only an administrator may grant; of a loaded agent, every tool its file names. */
  tools: z.array(AgentToolSchema),
  /** Of a clone, how many of its grants are of abilities that no longer exist. */
  tools_gone: z.number(),
  /** How many context prompts whoever copied it couldn't see. */
  context_prompts: z.number(),
  /** How many provider instances the user can't use. */
  provider_instances: z.number(),
  /** It had a rotation; the new one has none. */
  rotation: z.boolean(),
  /** What is never copied, in the server's words. */
  never_copied: z.array(z.string()),
});
type LeftOut = z.infer<typeof LeftOutSchema>;

const NewCopySchema = z.object({ agent: AgentSchema, left_out: LeftOutSchema });
/** A new agent of the user's, and what it lacks. */
export interface NewCopy {
  agent: Agent;
  leftOut: LeftOut;
}

const asNewCopy = (answer: JsonValue): NewCopy => {
  const { agent, left_out: leftOut } = NewCopySchema.parse(answer);
  return { agent, leftOut };
};

/** A new agent of the user's set up as agent `agentId`. */
export async function cloneAgent(client: ZephyrexClient, agentId: string): Promise<NewCopy> {
  return asNewCopy(await client.post(`${AGENT_ENDPOINT}/${encodeURIComponent(agentId)}/clone`));
}

/** Agent `agentId` as a file, as the server writes it; 409 (too large for a file) is said in words. */
export async function exportAgent(client: ZephyrexClient, agentId: string): Promise<JsonValue> {
  try {
    return await client.get(`${AGENT_ENDPOINT}/${encodeURIComponent(agentId)}/export`);
  } catch (error) {
    if (error instanceof ApiError && error.status === HTTP_CONFLICT) {
      throw new Error(`This agent is too large to save as a file: ${error.detail}`, { cause: error });
    }
    throw error;
  }
}

/** A file's name for agent `name`: its letters and digits, the rest as dashes. */
export const agentFileName = (name: string): string => {
  const stem = name
    .normalize('NFKD')
    .replaceAll(/[^\p{L}\p{N}]+/gu, '-')
    .replaceAll(/^-+|-+$/g, '');
  return `${stem === '' ? 'agent' : stem}.agent.json`;
};

/**
 * A new agent of the user's from the text of a file an export made. It gets no tools: those the file
 * names come back in `leftOut.tools`. A file that isn't JSON, or that the server refuses (an unknown
 * field, another format, over its limits), is said in words.
 */
export async function importAgent(client: ZephyrexClient, text: string): Promise<NewCopy> {
  let file: JsonValue;
  try {
    file = z.json().parse(JSON.parse(text));
  } catch (error) {
    throw new Error('That file is not an agent’s file: it is not JSON.', { cause: error });
  }
  try {
    return asNewCopy(await client.post(`${AGENT_ENDPOINT}/import`, file));
  } catch (error) {
    if (error instanceof ApiError && error.status === HTTP_UNPROCESSABLE) {
      throw new Error(`That file can’t be loaded: ${error.detail}`, { cause: error });
    }
    throw error;
  }
}
