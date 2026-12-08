// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactNode, useEffect } from 'react';
import { devWarning } from '../../log';
import { useRole } from '../hooks';
import { holdsRole, type RoleGate } from '../roleGate';

interface Guarded {
  children: ReactNode;
  fallback?: ReactNode;
}

/** Who sees `children`: `gate`, or the deprecated `role` (one of the two, never both). */
export type RequireRoleProps = Guarded &
  (
    | { gate: RoleGate; role?: never }
    | {
        /**
         * @deprecated Use `gate`, which takes the same values. A `role` prop reads as an ARIA role to
         * the a11y linters (biome's useValidAriaRole), so every app that wrote it was flagged.
         */
        role: RoleGate;
        gate?: never;
      }
  );

/** The same props as the component reads them, where the alias is not yet a mistake to flag. */
type ReadProps = Guarded & ({ gate: RoleGate; role?: never } | { role: RoleGate; gate?: never });

/** The gate the props set, by either name. */
function gateOf(read: ReadProps): RoleGate {
  if (read.gate !== undefined) {
    return read.gate;
  }
  return read.role;
}

/** Whether this process has named the deprecated `role` prop yet: it is named once. */
let roleNamed = false;

/**
 * `children` for someone holding `gate` (`'root'`: the server's ROOT account), `fallback` for anyone
 * else and while the role loads. A UI gate only: the server refuses the requests itself.
 */
export function RequireRole(props: RequireRoleProps): ReactNode {
  const read: ReadProps = props;
  const { children, fallback = null } = read;
  const byRole = read.gate === undefined;
  const gate = gateOf(read);
  useEffect(() => {
    if (byRole && !roleNamed) {
      roleNamed = true;
      devWarning("RequireRole's role prop is deprecated; use gate, which takes the same values.");
    }
  }, [byRole]);
  return holdsRole(gate, useRole()) ? children : fallback;
}
