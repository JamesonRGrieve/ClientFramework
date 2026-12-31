// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';

/** The server's built-in roles: public, the same for everyone (server 0580d8b8 and later). */
export const BUILT_IN_ROLES_PATH = '/v1/role/public/built-in';

/** A role every server has; its id is a setting of that server (`*_ROLE_ID`), not a constant. */
const BuiltInRoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  friendly_name: z.string(),
  // The role whose permissions this one includes.
  parent_id: z.string().nullable().optional(),
});
export type BuiltInRole = z.infer<typeof BuiltInRoleSchema>;

export const BuiltInRolesSchema = z.object({ roles: z.array(BuiltInRoleSchema) });

const USER_ID = 'FFFFFFFF-0000-0000-0000-FFFFFFFFFFFF';
const ADMIN_ID = 'FFFFFFFF-0000-0000-AAAA-FFFFFFFFFFFF';
const SUPERADMIN_ID = 'FFFFFFFF-0000-0000-FFFF-FFFFFFFFFFFF';

/**
 * The built-in roles of a server left at its default settings, and what the test and story servers
 * answer. A server older than the built-in roles route doesn't tell its ids, so these are assumed
 * for it, as before; such a server set up with its own ids shows nobody as admin until updated.
 */
export const DEFAULT_BUILT_IN_ROLES: readonly BuiltInRole[] = [
  { id: USER_ID, name: 'user', friendly_name: 'User', parent_id: null },
  { id: ADMIN_ID, name: 'admin', friendly_name: 'Admin', parent_id: USER_ID },
  { id: SUPERADMIN_ID, name: 'superadmin', friendly_name: 'Superadmin', parent_id: ADMIN_ID },
];

/** The id of the built-in role named `name` among `roles`, or null while unknown or when it has none. */
export const builtInRoleId = (roles: readonly BuiltInRole[] | undefined, name: string): string | null =>
  roles?.find((role) => role.name === name)?.id ?? null;
