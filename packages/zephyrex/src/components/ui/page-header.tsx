// SPDX-License-Identifier: AGPL-3.0-or-later
import Link from 'next/link.js';
import type { ReactNode } from 'react';

/**
 * The top of an app page: its title, a line on what it is for, and the page's own actions on the
 * right (on a phone, under the title). Forms to add something open from an action here rather than
 * filling the page. The page body owns its one h1, and this is it (a SidebarPage title is chrome).
 * A detail page gives `back`, a quiet link above the title to the list it came from; a list can give
 * `titleAside`, its count beside the title.
 */
export function PageHeader({
  title,
  description,
  actions,
  meta,
  back,
  id,
  titleAside,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** A small line under the description: a count, a status, a last-updated time. */
  meta?: ReactNode;
  /** Where "up" is, as the link above the title shows it: `{ href: '/books', label: 'Books' }`. */
  back?: { href: string; label: string };
  /** The h1's id, for a section or dialog that is `aria-labelledby` it. */
  id?: string;
  /** Beside the title, on its row and outside the h1's name: a count or a badge. */
  titleAside?: ReactNode;
}): ReactNode {
  // A long unbroken title (a feed's URL) wraps anywhere rather than widening the page.
  const heading = (
    <h1 id={id} className='min-w-0 text-2xl font-semibold tracking-tight text-balance [overflow-wrap:anywhere] sm:text-3xl'>
      {title}
    </h1>
  );
  return (
    <header className='flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
      <div className='flex min-w-0 flex-col gap-1'>
        {back !== undefined && (
          <Link href={back.href} className='w-fit text-sm text-muted-foreground hover:underline'>
            <span aria-hidden='true'>← </span>
            {back.label}
          </Link>
        )}
        {titleAside === undefined ? (
          heading
        ) : (
          <div className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1'>
            {heading}
            {titleAside}
          </div>
        )}
        {description !== undefined && <p className='max-w-prose text-muted-foreground'>{description}</p>}
        {meta !== undefined && <div className='text-sm text-muted-foreground'>{meta}</div>}
      </div>
      {actions !== undefined && <div className='flex shrink-0 flex-wrap items-center gap-2'>{actions}</div>}
    </header>
  );
}
