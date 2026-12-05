// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { SkeletonRows } from './skeleton';

/**
 * What a list shows when it has no rows to show: placeholder rows while it loads (announced as
 * `label` to assistive technology through SkeletonRows), then one muted line saying why it is empty.
 * For a whole page with nothing in it yet, use `EmptyState`; for a load that failed, `LoadProblem`.
 */
export function ListStatus({
  loading,
  children,
  rows = 3,
  label,
}: {
  loading: boolean;
  /** Why the list is empty, shown once it has loaded. */
  children: ReactNode;
  rows?: number;
  /** What screen readers hear while it loads. */
  label?: string;
}): ReactNode {
  if (loading) {
    return <SkeletonRows rows={rows} label={label ?? 'Loading'} />;
  }
  return <p className='text-sm text-muted-foreground'>{children}</p>;
}
