// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { z } from 'zod';
import { HTTP_STATUS } from '../../../api/httpStatus';
import { ApiError, type ZephyrexClient } from '../../client';
import { useRead } from '../../hooks';

/** The server's explicit noes on one record (its `acl_rbac` extension, qq #813). */
export const ACCESS_DENIAL_ENDPOINT = '/v1/access-denial';
/** The server extension that keeps people from records: without it, nobody can be kept out. */
export const ACL_EXTENSION = 'acl_rbac';

/** What a denial can forbid, in the server's order; a no to seeing a record is a no to all of it. */
export const DENIAL_LEVELS = [
  { field: 'deny_view', label: 'See it', hint: 'and so everything else' },
  { field: 'deny_execute', label: 'Run it', hint: null },
  { field: 'deny_copy', label: 'Copy it', hint: null },
  { field: 'deny_edit', label: 'Change it', hint: null },
  { field: 'deny_delete', label: 'Delete it', hint: null },
  { field: 'deny_share', label: 'Share it', hint: null },
] as const;
export type DenialField = (typeof DENIAL_LEVELS)[number]['field'];

const optionalText = z.string().nullable().optional();

/** One denial as the server lists it (DenialEntry). */
export const DenialSchema = z.object({
  id: z.string(),
  resource_type: z.string(),
  resource_id: z.string(),
  user_id: optionalText,
  team_id: optionalText,
  role_id: optionalText,
  deny_view: z.boolean(),
  deny_execute: z.boolean(),
  deny_copy: z.boolean(),
  deny_edit: z.boolean(),
  deny_delete: z.boolean(),
  deny_share: z.boolean(),
  expires_at: optionalText,
  denied_by_user_id: optionalText,
  // The row's version, sent back verbatim as If-Match when it is removed.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Denial = z.infer<typeof DenialSchema>;

const DenialListSchema = z.object({ denials: z.array(DenialSchema) });

/** Who a new denial keeps out: one user, or one team, or only one role's holders within a team. */
export type DenialTarget = { kind: 'user'; userId: string } | { kind: 'team'; teamId: string; roleId: string | null };

/** What a new denial forbids, and when it stops holding (never, if null). */
export interface DenialTerms {
  fields: readonly DenialField[];
  expiresAt: string | null;
}

/** The record's denials, as only someone who may share it is shown them. */
export const denialsPath = (resourceType: string, resourceId: string): string =>
  `${ACCESS_DENIAL_ENDPOINT}/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}`;

/** Whether `error` is the server's refusal to show the denials to someone who may not share the record. */
export const isForbidden = (error: Error | undefined): boolean =>
  error instanceof ApiError && error.status === HTTP_STATUS.FORBIDDEN;

/**
 * Who is kept from one record of `resourceType` (its table, such as `agents`), oldest first. The
 * server answers 403 to a viewer who may not share the record (isForbidden tells), and 404 for one
 * they cannot see.
 */
export function useAccessDenials(resourceType: string, resourceId: string): SWRResponse<Denial[], Error, undefined> {
  return useRead(
    denialsPath(resourceType, resourceId),
    async (client, path) => DenialListSchema.parse(await client.get(path)).denials,
  );
}

/** What a denial forbids, as its levels in the server's order. */
export const deniedLevels = (denial: Denial): (typeof DENIAL_LEVELS)[number][] =>
  DENIAL_LEVELS.filter(({ field }) => denial[field]);

/** The body of a new denial: one level at least, the target named, an end only when given. */
export function denialBody(
  resourceType: string,
  resourceId: string,
  target: DenialTarget,
  terms: DenialTerms,
): Record<string, string | boolean> {
  const who: Record<string, string> =
    target.kind === 'user'
      ? { user_id: target.userId }
      : { team_id: target.teamId, ...(target.roleId === null ? {} : { role_id: target.roleId }) };
  const levels = Object.fromEntries(DENIAL_LEVELS.map(({ field }) => [field, terms.fields.includes(field)]));
  return {
    resource_type: resourceType,
    resource_id: resourceId,
    ...who,
    ...levels,
    ...(terms.expiresAt === null ? {} : { expires_at: terms.expiresAt }),
  };
}

/** Keeps `target` from the record as `terms` say; the server refuses what it may not make (403, 422). */
export const denyAccess = async (
  client: ZephyrexClient,
  resourceType: string,
  resourceId: string,
  target: DenialTarget,
  terms: DenialTerms,
): Promise<Denial> =>
  DenialSchema.parse(await client.post(ACCESS_DENIAL_ENDPOINT, denialBody(resourceType, resourceId, target, terms)));

/** Removes `seen` as read, so what its target was granted holds again; refused (412) if it changed. */
export const removeDenial = async (client: ZephyrexClient, seen: Denial): Promise<void> => {
  await client.delete(`${ACCESS_DENIAL_ENDPOINT}/${encodeURIComponent(seen.id)}`, seen);
};
