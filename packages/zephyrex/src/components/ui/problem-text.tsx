// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * One sentence saying what went wrong, inline beside the control or form it is about, announced as
 * an alert. Renders nothing while there is no problem (null, undefined or ''), so it can stand in
 * place unconditionally. For something that failed to load, use `LoadProblem`, which offers a retry.
 */
export function ProblemText({
  children,
  className,
}: {
  children: string | null | undefined;
  className?: string;
}): ReactNode {
  if (children === null || children === undefined || children === '') {
    return null;
  }
  return (
    <p role='alert' className={cn('text-sm text-destructive', className)}>
      {children}
    </p>
  );
}
