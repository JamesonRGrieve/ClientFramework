// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { ReactNode } from 'react';
import { useRole } from '../hooks';
import { holdsRole, type RoleGate } from '../roleGate';

/**
 * `children` for someone holding `role` (`'root'`: the server's ROOT account), `fallback` for anyone
 * else and while the role loads. A UI gate only: the server refuses the requests itself.
 */
export function RequireRole({
  role,
  children,
  fallback = null,
}: {
  role: RoleGate;
  children: ReactNode;
  fallback?: ReactNode;
}): ReactNode {
  return holdsRole(role, useRole()) ? children : fallback;
}
