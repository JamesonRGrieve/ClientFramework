// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { ViewVerticalIcon } from '@radix-ui/react-icons';
import { usePathname } from 'next/navigation.js';
import { DEFAULT_SIDEBAR_TITLE, useSidebarContent } from './SidebarContentManager';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenuButton,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';

/** The path prefixes the context sidebar once showed on by default; pass them as `visibleOn` to keep that. */
export const DEFAULT_CONTEXT_SIDEBAR_PATHS: readonly string[] = ['/chat', '/resident/', '/team', '/provider', '/rotation'];

/**
 * The right-hand menu: context for the current page and its state (App Layout standard). It shows
 * exactly when the page has declared context with `<SidebarContent>`, so a page with none shows no
 * right menu. `visibleOn` overrides that with path prefixes, for an app that still wants them.
 */
export function SidebarContext({
  visibleOn,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  /** Path prefixes the sidebar shows on, instead of whenever the page has declared context. */
  visibleOn?: readonly string[];
}) {
  const { toggleSidebar } = useSidebar('right');
  const { content, title } = useSidebarContent();
  const pathname = usePathname();

  const shown = visibleOn === undefined ? content !== null : visibleOn.some((path) => pathname.startsWith(path));
  if (!shown) {
    return null;
  }

  return (
    <Sidebar collapsible='icon' side='right' {...props}>
      <SidebarHeader>
        {title !== DEFAULT_SIDEBAR_TITLE && <h3 className='group-data-[collapsible=icon]:hidden'>{title}</h3>}
      </SidebarHeader>
      <SidebarContent>{content}</SidebarContent>
      <SidebarFooter>
        <SidebarMenuButton tooltip='Expand Sidebar' side='right' onClick={toggleSidebar}>
          <ViewVerticalIcon />
          <span>Collapse Sidebar</span>
        </SidebarMenuButton>
      </SidebarFooter>
      <SidebarRail side='right' />
    </Sidebar>
  );
}
