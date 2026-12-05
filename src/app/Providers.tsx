'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { ZephyrexApp } from 'zephyrex';
import { SidebarContext } from 'zephyrex/components/appwrapper/src/SidebarContext';
import { SidebarMain } from 'zephyrex/components/appwrapper/src/SidebarMain';
import config from '@/zephyrex.config';

/**
 * The framework shell and its sidebars, imported on the client: the config carries components (nav
 * icons, extensions' pages and slots), which a server layout cannot pass to a client component as a
 * prop. Passed from layout.tsx, every page of a production build answers 500.
 */
export function Providers({ children }: { children: ReactNode }): ReactNode {
  return (
    <ZephyrexApp config={config}>
      <SidebarMain side='left' />
      {children}
      <SidebarContext side='right' />
    </ZephyrexApp>
  );
}
