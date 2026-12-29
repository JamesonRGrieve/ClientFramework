// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { usePathname } from 'next/navigation.js';

import { FaRobot } from 'react-icons/fa';
import { CommandPalette } from './CommandPalette';
import { NavMain } from './NavMain';
import { ToggleSidebar } from './ToggleSidebar';
import { accountsEnabled, DEFAULT_AUTH_PATH, sidebarShownOn } from '@/lib/zephyrex/authPath';
import { useZephyrexConfig } from '@/lib/zephyrex/ZephyrexProvider';
import { NavUser } from '@/components/appwrapper/src/NavUser';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail } from '@/components/ui/sidebar';


export function SidebarMain({ children, ...props }: React.ComponentProps<typeof Sidebar> & { children?: React.ReactNode }) {
  const pathname = usePathname();
  const { config } = useZephyrexConfig();
  const authPath = config.auth?.authPath ?? DEFAULT_AUTH_PATH;

  if (!sidebarShownOn(pathname, authPath, config.app.visitorPaths)) {
    return null;
  }

  return (
    <Sidebar collapsible='icon' {...props} className='hide-scrollbar'>
      <SidebarHeader>
        <SidebarLogo />
      </SidebarHeader>
      <SidebarContent>
        <CommandPalette />
        <NavMain />
        {children}
      </SidebarContent>
      <SidebarFooter>
        <ToggleSidebar side='left' />
        {accountsEnabled(config) && <NavUser />}
      </SidebarFooter>
      <SidebarRail side='left' />
    </Sidebar>
  );
}

/**
 * The app's mark (`config.app.logo`, a placeholder when it has none) and name, the name hidden when collapsed.
 * Centred in the menu's width with equal space on every side (operator, 2026-12-29, CFCapstone#30).
 */
export function SidebarLogo() {
  const { config } = useZephyrexConfig();
  const Logo = config.app.logo;
  return (
    <div className='flex items-center justify-center gap-2 w-full p-2'>
      {Logo === undefined ? (
        <div className='flex items-center justify-center rounded-lg aspect-square size-8 bg-sidebar-primary text-sidebar-primary-foreground flex-shrink-0'>
          <FaRobot className='size-4' />
        </div>
      ) : (
        <div className='flex items-center justify-center aspect-square size-8 flex-shrink-0'>
          <Logo />
        </div>
      )}
      <div className='min-w-0 text-sm leading-tight text-center hidden md:block group-data-[collapsible=icon]:hidden'>
        <span className='font-semibold text-lg truncate block'>{config.app.brandName ?? config.app.name}</span>
      </div>
    </div>
  );
}
