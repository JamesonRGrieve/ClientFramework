// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Who a nav entry, an account-page tab or a `RequireRole` is for. `'admin'` takes an admin or a
 * superadmin of the active team, `'superadmin'` only a superadmin of it, and `'root'` only the
 * server's ROOT account (GET /v1/user's `is_root`), whatever its team role.
 */
export type RoleGate = 'admin' | 'superadmin' | 'root';

/** What the viewer holds: their role in the active team, and whether they are ROOT. */
export interface RoleFlags {
  readonly isAdmin: boolean;
  readonly isSuperAdmin: boolean;
  readonly isRoot: boolean;
}

/**
 * Whether `role` passes `gate`. Each flag is false until what it is read from has loaded, so a
 * gated thing stays hidden meanwhile rather than flashing up. Not a security boundary: the server
 * refuses anyone else, and each page guards itself.
 */
export function holdsRole(gate: RoleGate, role: RoleFlags): boolean {
  switch (gate) {
    case 'admin':
      return role.isAdmin;
    case 'superadmin':
      return role.isSuperAdmin;
    case 'root':
      return role.isRoot;
  }
}
