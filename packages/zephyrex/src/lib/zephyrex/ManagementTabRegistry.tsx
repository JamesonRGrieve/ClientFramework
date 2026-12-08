// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { createContext, type JSX, type ReactNode, Suspense, useContext, useMemo } from 'react';
import { useActiveExtensions } from './ExtensionRegistry';
import { type Role, useRole } from './hooks';
import type { ManagementTab, ZephyrexClientExtension } from './types';
import { byPriority } from './priority';
import { devWarning } from '@/lib/log';

interface ManagementTabContextValue {
  tabs: ManagementTab[];
}

const ManagementTabContext = createContext<ManagementTabContextValue>({ tabs: [] });

/**
 * The extensions' account-page sections, lowest priority first. Extensions that share a section
 * (the SDK extensions share one download list) register the same id, and it appears once.
 */
export function collectTabs(extensions: readonly ZephyrexClientExtension[]): ManagementTab[] {
  const byId = new Map<string, ManagementTab>();
  for (const tab of extensions.flatMap((extension) => extension.managementTabs ?? [])) {
    const first = byId.get(tab.id);
    if (first === undefined) {
      byId.set(tab.id, tab);
    } else if (first.component !== tab.component) {
      devWarning(`Two account-page sections share the id "${tab.id}" with different components: only the first is shown.`);
    }
  }
  return byPriority([...byId.values()]);
}

/** Account-page sections from the active extensions (`useActiveExtensions`), lowest priority first. */
export function useManagementTabs(): ManagementTab[] {
  return useContext(ManagementTabContext).tabs;
}

export function ManagementTabProvider({
  extensions,
  children,
}: {
  extensions: ZephyrexClientExtension[];
  children: ReactNode;
}): JSX.Element {
  const { active } = useActiveExtensions(extensions);
  const value = useMemo(() => ({ tabs: collectTabs(active) }), [active]);

  return <ManagementTabContext value={value}>{children}</ManagementTabContext>;
}

/** The tabs `role` may see: a tab without `requireRole` is for every signed-in user. */
export function visibleTabs(tabs: readonly ManagementTab[], role: Role): ManagementTab[] {
  return tabs.filter((tab) => {
    if (tab.requireRole === undefined) {
      return true;
    }
    return tab.requireRole === 'superadmin' ? role.isSuperAdmin : role.isAdmin;
  });
}

export const managementAnchor = (tab: ManagementTab): string => `manage-${tab.id}`;

/** Renders the extensions' account-page sections the signed-in user may see, each linkable by its anchor. */
export function ManagementSections(): JSX.Element {
  const tabs = visibleTabs(useManagementTabs(), useRole());
  return (
    <>
      {tabs.map((tab) => {
        const Section = tab.component;
        return (
          <section key={tab.id} id={managementAnchor(tab)} aria-label={tab.label} className='scroll-mt-16 empty:hidden'>
            <Suspense fallback={<p className='text-sm text-muted-foreground'>Loading {tab.label}…</p>}>
              <Section />
            </Suspense>
          </section>
        );
      })}
    </>
  );
}
