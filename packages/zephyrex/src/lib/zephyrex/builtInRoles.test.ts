// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { BuiltInRolesSchema, builtInRoleId, DEFAULT_BUILT_IN_ROLES } from './builtInRoles';

describe('the built-in roles', () => {
  it('names each default role’s id, and none while the roles are unknown or lack it', () => {
    expect(builtInRoleId(DEFAULT_BUILT_IN_ROLES, 'admin')).toBe('FFFFFFFF-0000-0000-AAAA-FFFFFFFFFFFF');
    expect(builtInRoleId(DEFAULT_BUILT_IN_ROLES, 'superadmin')).toBe('FFFFFFFF-0000-0000-FFFF-FFFFFFFFFFFF');
    expect(builtInRoleId(undefined, 'admin')).toBeNull();
    expect(builtInRoleId(DEFAULT_BUILT_IN_ROLES, 'owner')).toBeNull();
  });

  it('reads the server’s answer, each role including its parent’s', () => {
    const { roles } = BuiltInRolesSchema.parse({ roles: DEFAULT_BUILT_IN_ROLES });
    expect(roles.map(({ name }) => name)).toEqual(['user', 'admin', 'superadmin']);
    expect(roles.map(({ parent_id: parent }) => parent)).toEqual([
      null,
      builtInRoleId(roles, 'user'),
      builtInRoleId(roles, 'admin'),
    ]);
    expect(() => BuiltInRolesSchema.parse({})).toThrow();
  });
});
