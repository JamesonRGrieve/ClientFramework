// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { ReactNode } from 'react';
import type { Versioned } from '../client';
import type { GuardedSave } from '../useGuardedSave';
import { ConflictPanel, type ConflictField } from './ConflictPanel';

export interface GuardedConflictProps<T extends Versioned> {
  /** The guarded write whose refused change is shown: `useGuardedSave`'s answer. */
  action: Pick<GuardedSave<T>, 'conflict' | 'resolve' | 'discard'>;
  /** Given the resolving write, so the page can report how it went (`useWriteNotice().settle`). */
  onResolve: (writing: Promise<boolean>) => void;
  /** The fields to compare; none for a change such as a delete or a revoke. */
  fields?: readonly ConflictField<T>[];
  /** The resolving button's label when there are no fields to compare: "Delete anyway". */
  applyLabel?: string;
}

const NO_FIELDS: readonly never[] = [];

/**
 * A guarded write's conflict panel, shown only while the write is refused as stale: resolving it
 * writes the merged changes over the row as it is now, and discarding it drops them.
 */
export function GuardedConflict<T extends Versioned>({
  action,
  onResolve,
  fields = NO_FIELDS,
  applyLabel,
}: GuardedConflictProps<T>): ReactNode {
  if (action.conflict === null) {
    return null;
  }
  return (
    <ConflictPanel
      conflict={action.conflict}
      fields={fields}
      applyLabel={applyLabel}
      onResolve={(merged) => {
        onResolve(action.resolve(merged));
      }}
      onDiscard={action.discard}
    />
  );
}
