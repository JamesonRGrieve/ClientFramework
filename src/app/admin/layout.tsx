'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { useRole, useUser } from 'zephyrex';
import { SidebarInset } from 'zephyrex/ui/sidebar';

/** What an account other than ROOT sees in place of an operations page. */
function RootOnly(): ReactNode {
  return (
    <p role='status' className='p-6 text-sm text-muted-foreground'>
      These pages are for the server&apos;s root account.
    </p>
  );
}

/** Nothing while the user loads, so ROOT never sees the note flash first; then the page or the note. */
function AdminContent({ children }: { children: ReactNode }): ReactNode {
  const { isLoading } = useUser();
  const { isRoot } = useRole();
  if (isLoading) {
    return null;
  }
  return isRoot ? children : <RootOnly />;
}

/**
 * The ROOT account's operations pages. Every one of their routes answers ROOT only, so another
 * account sees a note in place of a page full of refusals. The middleware already sends a
 * signed-out visitor to sign in (`/admin` is a private route); this is a UI gate, and the server
 * still refuses everyone else.
 */
export default function AdminLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <SidebarInset>
      <AdminContent>{children}</AdminContent>
    </SidebarInset>
  );
}
