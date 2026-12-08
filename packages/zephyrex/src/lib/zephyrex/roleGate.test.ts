// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { holdsRole, type RoleFlags, type RoleGate } from './roleGate';

const NOBODY: RoleFlags = { isAdmin: false, isSuperAdmin: false, isRoot: false };
const ADMIN: RoleFlags = { ...NOBODY, isAdmin: true };
const SUPERADMIN: RoleFlags = { ...ADMIN, isSuperAdmin: true };
const ROOT: RoleFlags = { ...NOBODY, isRoot: true };

describe('holdsRole', () => {
  it.each<[RoleGate, RoleFlags, boolean]>([
    ['admin', NOBODY, false],
    ['admin', ADMIN, true],
    ['admin', SUPERADMIN, true],
    ['superadmin', ADMIN, false],
    ['superadmin', SUPERADMIN, true],
    ['root', SUPERADMIN, false],
    ['root', ROOT, true],
    ['admin', ROOT, false],
  ])('%s, for %o: %s', (gate, role, expected) => {
    expect(holdsRole(gate, role)).toBe(expected);
  });
});
