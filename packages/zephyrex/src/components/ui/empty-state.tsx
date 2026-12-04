// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';

/**
 * What a page or a list shows before it has anything: an icon, what will appear here, and the action
 * that starts it. A faint preview of the filled view can go in `preview`. One of a data view's four
 * states, beside `SkeletonRows` (loading), `LoadProblem` (failed) and the data itself.
 */
export function EmptyState({
  icon,
  title,
  children,
  action,
  preview,
}: {
  icon?: ReactNode;
  title: string;
  /** A line or two on what will appear here, and why it is worth starting. */
  children?: ReactNode;
  /** The button or link that starts it. */
  action?: ReactNode;
  /** A faint, decorative picture of the filled view, faded out downwards. */
  preview?: ReactNode;
}): ReactNode {
  return (
    <section className='relative overflow-hidden rounded-xl border border-dashed bg-muted/20 px-6 py-10 text-center'>
      {preview !== undefined && (
        <div
          aria-hidden='true'
          className='pointer-events-none absolute inset-0 opacity-25 [mask-image:linear-gradient(to_bottom,black,transparent)]'
        >
          {preview}
        </div>
      )}
      <div className='relative mx-auto flex max-w-md flex-col items-center gap-3'>
        {icon !== undefined && (
          <span
            aria-hidden='true'
            className='inline-flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary [&>svg]:size-6'
          >
            {icon}
          </span>
        )}
        <h2 className='text-lg font-semibold'>{title}</h2>
        {children !== undefined && <div className='text-sm text-muted-foreground'>{children}</div>}
        {action !== undefined && <div className='mt-1 flex flex-wrap justify-center gap-2'>{action}</div>}
      </div>
    </section>
  );
}
