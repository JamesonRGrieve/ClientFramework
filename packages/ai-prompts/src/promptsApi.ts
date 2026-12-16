// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  ApiError,
  type GuardedSave,
  recordApi,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { z } from 'zod';

export const PROMPT_ENDPOINT = '/v1/prompt';
export const ARGUMENT_ENDPOINT = '/v1/prompt-argument';

const HTTP_NOT_FOUND = 404;

const optionalText = z.string().nullable().optional();

/** A stored prompt, its variables marked {VARIABLE_NAME}. Its owner and team never change. */
export const PromptSchema = z.object({
  id: z.string(),
  name: optionalText,
  description: optionalText,
  favourite: z.boolean(),
  content: z.string(),
  user_id: optionalText,
  team_id: optionalText,
  // The row's version, sent back verbatim as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Prompt = z.infer<typeof PromptSchema>;

/** One of a prompt's variables, with the value used when none is given (none: required). */
export const ArgumentSchema = z.object({
  id: z.string(),
  prompt_id: z.string(),
  name: optionalText,
  default_value: optionalText,
  created_at: optionalText,
  updated_at: optionalText,
});
export type Argument = z.infer<typeof ArgumentSchema>;

/** A prompt filled from the values given and its arguments' defaults, and what is still missing. */
export const BuiltPromptSchema = z.object({ text: z.string(), missing: z.array(z.string()) });
export type BuiltPrompt = z.infer<typeof BuiltPromptSchema>;

/** What a new prompt is made from. A type, not an interface: it is sent as a JSON body, whose type needs an index signature. */
export type NewPrompt = {
  name: string;
  description: string | null;
  content: string;
};

/** What a change to a prompt may send: its words, and whether it is a favourite. */
type PromptChanges = Partial<Pick<Prompt, 'name' | 'description' | 'content' | 'favourite'>>;

/** What a new argument is made from: the prompt it belongs to, its variable and its default. */
type NewArgument = { prompt_id: string; name: string; default_value: string | null };

/** An argument's variable never changes; only its default does. */
type ArgumentChanges = Partial<Pick<Argument, 'default_value'>>;

const PromptEnvelopeSchema = z.object({ prompt: PromptSchema });

const promptRecords = recordApi<Prompt, NewPrompt, PromptChanges>({
  endpoint: PROMPT_ENDPOINT,
  resource: 'prompt',
  schema: PromptSchema,
});
const argumentRecords = recordApi<Argument, NewArgument, ArgumentChanges>({
  endpoint: ARGUMENT_ENDPOINT,
  resource: 'prompt_argument',
  schema: ArgumentSchema,
});
const promptPath = promptRecords.path;

/** Favourites first, then by name. */
const byFavouriteThenName = (a: Prompt, b: Prompt): number =>
  Number(b.favourite) - Number(a.favourite) || (a.name ?? '').localeCompare(b.name ?? '');

/** The prompts the user can see, favourites first. */
export function usePrompts(): SWRResponse<Prompt[], Error, undefined> {
  return useList(PROMPT_ENDPOINT, 'prompts', PromptSchema, { sort: byFavouriteThenName });
}

/** One prompt, or `null` when it doesn't exist or isn't the user's to see (the server answers 404 for both). */
export function usePrompt(id: string): SWRResponse<Prompt | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<Prompt | null>(useProtectedKey(promptPath(id)), async () => {
    try {
      return PromptEnvelopeSchema.parse(await client.get(promptPath(id))).prompt;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/** A prompt's arguments, by name. */
export function useArguments(promptId: string): SWRResponse<Argument[], Error, undefined> {
  return useList(ARGUMENT_ENDPOINT, 'prompt_arguments', ArgumentSchema, {
    params: { prompt_id: promptId },
    sort: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
  });
}

/** Stores a prompt as the user's; resolves to what the server stored. */
export async function createPrompt(client: ZephyrexClient, prompt: NewPrompt): Promise<Prompt> {
  return promptRecords.create(client, prompt);
}

/** Gives a prompt an argument for variable `name`, with `defaultValue` (null: required). */
export async function createArgument(
  client: ZephyrexClient,
  promptId: string,
  name: string,
  defaultValue: string | null,
): Promise<Argument> {
  return argumentRecords.create(client, { prompt_id: promptId, name, default_value: defaultValue });
}

/** The prompt filled from `variables`, then its arguments' defaults. */
export async function buildPrompt(
  client: ZephyrexClient,
  promptId: string,
  variables: Readonly<Record<string, string>>,
): Promise<BuiltPrompt> {
  return BuiltPromptSchema.parse(await client.post(`${promptPath(promptId)}/build`, { variables: { ...variables } }));
}

export interface PromptActions {
  /** `update.save(prompt, changes)`: change it, guarded by it as loaded. */
  update: GuardedSave<Prompt>;
  /** `remove.save(prompt, {})`: delete it, guarded by it as loaded. */
  remove: GuardedSave<Prompt>;
}

/**
 * The writes to prompt `id`. The prompts listed take each write through themselves; the prompt
 * shown is read again after a change.
 */
export function usePromptActions(id: string): PromptActions {
  const client = useClient();
  const { mutate: refreshPrompt } = usePrompt(id);
  const update = useCallback(
    async (seen: Prompt, changes: Partial<Prompt>): Promise<void> => {
      await promptRecords.update(client, seen, changes);
      await refreshPrompt();
    },
    [client, refreshPrompt],
  );
  const remove = useCallback(
    async (seen: Prompt): Promise<void> => {
      await promptRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, PromptSchema), remove: useGuardedSave(remove, PromptSchema) };
}

export interface ArgumentActions {
  /** `update.save(argument, { default_value })`: change its default, guarded by it as loaded. */
  update: GuardedSave<Argument>;
  /** `remove.save(argument, {})`: delete it, guarded by it as loaded. */
  remove: GuardedSave<Argument>;
}

/**
 * The writes to `promptId`'s arguments. Their list is held mounted here (the page's own reads share
 * it), so each write is taken through by it.
 */
export function useArgumentActions(promptId: string): ArgumentActions {
  const client = useClient();
  useArguments(promptId);
  const update = useCallback(
    async (seen: Argument, changes: Partial<Argument>): Promise<void> => {
      await argumentRecords.update(client, seen, changes);
    },
    [client],
  );
  const remove = useCallback(
    async (seen: Argument): Promise<void> => {
      await argumentRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, ArgumentSchema), remove: useGuardedSave(remove, ArgumentSchema) };
}
