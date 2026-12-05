// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * How a notice is announced. `alert` is a problem: it interrupts, in the destructive colour.
 * `status` is an outcome (saved, sent): it waits for a pause, in the text's own colour.
 */
export type NoticeTone = 'alert' | 'status';

const TONE_CLASS: Record<NoticeTone, string> = {
  alert: 'text-sm text-destructive',
  status: 'text-sm',
};

/**
 * One sentence, inline beside the control or form it is about: what went wrong (`tone='alert'`, the
 * default) or what just happened (`tone='status'`). Renders nothing while there is nothing to say
 * (null, undefined or ''), so it can stand in place unconditionally. For something that failed to
 * load, use `LoadProblem`, which offers a retry.
 */
export function ProblemText({
  children,
  className,
  tone = 'alert',
}: {
  children: string | null | undefined;
  className?: string;
  tone?: NoticeTone;
}): ReactNode {
  if (children === null || children === undefined || children === '') {
    return null;
  }
  return (
    <p role={tone} className={cn(TONE_CLASS[tone], className)}>
      {children}
    </p>
  );
}
