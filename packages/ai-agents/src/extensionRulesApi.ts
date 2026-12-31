// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import { type GuardedSave, recordApi, useClient, useGuardedSave, useList, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const TEAM_EXTENSION_ENDPOINT = '/v1/team-extension';
export const USER_EXTENSION_ENDPOINT = '/v1/user-extension';

const optionalText = z.string().nullable().optional();

/** A team's rule for one extension: off or on for every agent and chain of the team, or up to each user. */
export const EXTENSION_RULES = ['off', 'on', 'user'] as const;
export type ExtensionRule = (typeof EXTENSION_RULES)[number];

/** Whether `value` is one of the rules a team may set. */
export const isExtensionRule = (value: string): value is ExtensionRule => EXTENSION_RULES.some((rule) => rule === value);

/** A team's rule about an extension (`/v1/team-extension`): only its admins set one, its members read them. */
export const TeamExtensionSchema = z.object({
  id: z.string(),
  team_id: z.string(),
  extension_id: z.string(),
  rule: z.enum(EXTENSION_RULES),
  created_at: optionalText,
  updated_at: optionalText,
});
export type TeamExtension = z.infer<typeof TeamExtensionSchema>;

/** A user's own choice about an extension (`/v1/user-extension`), counted where their team leaves it to them. */
export const UserExtensionSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  extension_id: z.string(),
  enabled: z.boolean(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type UserExtension = z.infer<typeof UserExtensionSchema>;

type TeamRuleChanges = { rule: ExtensionRule };
type ChoiceChanges = { enabled: boolean };

const teamRules = recordApi<TeamExtension, { team_id: string; extension_id: string; rule: ExtensionRule }, TeamRuleChanges>({
  endpoint: TEAM_EXTENSION_ENDPOINT,
  resource: 'team_extension',
  schema: TeamExtensionSchema,
});
const choices = recordApi<UserExtension, { user_id: string; extension_id: string; enabled: boolean }, ChoiceChanges>({
  endpoint: USER_EXTENSION_ENDPOINT,
  resource: 'user_extension',
  schema: UserExtensionSchema,
});

/** An extension's name as a heading: `web_search` reads "Web search". */
export const extensionTitle = (name: string): string => {
  const words = name.replaceAll('_', ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const byCreation = (a: { created_at?: string | null | undefined }, b: { created_at?: string | null | undefined }): number =>
  (a.created_at ?? '').localeCompare(b.created_at ?? '');

/** The rules of the teams the user is in (members read them), or of `teamId` alone. */
export const useTeamExtensionRules = (teamId?: string): SWRResponse<TeamExtension[], Error, undefined> =>
  useList<TeamExtension>(TEAM_EXTENSION_ENDPOINT, 'team_extensions', TeamExtensionSchema, {
    ...(teamId === undefined ? {} : { params: { team_id: teamId } }),
    sort: byCreation,
  });

/** The user's own choices (the server answers each user with theirs alone). */
export const useExtensionChoices = (): SWRResponse<UserExtension[], Error, undefined> =>
  useList<UserExtension>(USER_EXTENSION_ENDPOINT, 'user_extensions', UserExtensionSchema, { sort: byCreation });

/**
 * The rule that counts among one team's rules about one extension: none is up to each user, and of
 * two (made at once, from two tabs) the stricter counts, as the server reads them: off, then on.
 */
export const ruleOf = (rulesAboutIt: readonly TeamExtension[]): ExtensionRule => {
  if (rulesAboutIt.some(({ rule }) => rule === 'off')) {
    return 'off';
  }
  return rulesAboutIt.some(({ rule }) => rule === 'on') ? 'on' : 'user';
};

/** The user's choice among their choices about one extension: none is on, and one off among two wins. */
export const choiceOf = (choicesAboutIt: readonly UserExtension[]): boolean =>
  choicesAboutIt.every(({ enabled }) => enabled);

/** Sets the team's first rule about an extension, where it has none yet (team admins only: 403 otherwise). */
export async function ruleExtension(
  client: ZephyrexClient,
  teamId: string,
  extensionId: string,
  rule: ExtensionRule,
): Promise<TeamExtension> {
  return teamRules.create(client, { team_id: teamId, extension_id: extensionId, rule });
}

/** Records the user's first choice about an extension, where they have none yet. */
export async function chooseExtension(
  client: ZephyrexClient,
  userId: string,
  extensionId: string,
  enabled: boolean,
): Promise<UserExtension> {
  return choices.create(client, { user_id: userId, extension_id: extensionId, enabled });
}

/** Changing a team's rule (`save(rule, { rule })`), guarded by the rule as loaded; the team's rules are read again after. */
export function useTeamRuleChange(teamId: string): GuardedSave<TeamExtension> {
  const client = useClient();
  const { mutate } = useTeamExtensionRules(teamId);
  const change = useCallback(
    async (seen: TeamExtension, changes: Partial<TeamExtension>): Promise<void> => {
      await teamRules.update(client, seen, { rule: changes.rule ?? seen.rule });
      await mutate();
    },
    [client, mutate],
  );
  return useGuardedSave(change, TeamExtensionSchema);
}

/** Changing one of the user's choices (`save(choice, { enabled })`), guarded by the choice as loaded. */
export function useChoiceChange(): GuardedSave<UserExtension> {
  const client = useClient();
  const { mutate } = useExtensionChoices();
  const change = useCallback(
    async (seen: UserExtension, changes: Partial<UserExtension>): Promise<void> => {
      await choices.update(client, seen, { enabled: changes.enabled ?? seen.enabled });
      await mutate();
    },
    [client, mutate],
  );
  return useGuardedSave(change, UserExtensionSchema);
}
