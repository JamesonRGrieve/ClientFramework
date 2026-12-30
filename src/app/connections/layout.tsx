'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ReactNode } from 'react';
import { SidebarInset } from 'zephyrex/ui/sidebar';

export default function ConnectionsLayout({ children }: { children: ReactNode }): ReactNode {
  return <SidebarInset>{children}</SidebarInset>;
}
