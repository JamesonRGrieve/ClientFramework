// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useMemo } from 'react';
import { useRole } from './hooks';
import { navForRole } from './navOrder';
import type { NavItemDefinition } from './types';
import { useZephyrexConfig } from './ZephyrexProvider';

/**
 * The sidebar's entries for the signed-in person's role in the active team. An entry gated on a role
 * stays hidden until the role has loaded, so it never flashes up for someone without it.
 */
export function useNavItems(): NavItemDefinition[] {
  const { navItems } = useZephyrexConfig();
  const { isAdmin, isSuperAdmin } = useRole();
  return useMemo(() => navForRole(navItems, { isAdmin, isSuperAdmin }), [navItems, isAdmin, isSuperAdmin]);
}
