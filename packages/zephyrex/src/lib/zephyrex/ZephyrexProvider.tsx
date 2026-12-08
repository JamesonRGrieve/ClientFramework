// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { ConfiguredClient } from './configuredClient';
import { useActiveExtensions } from './ExtensionRegistry';
import { orderNav } from './navOrder';
import type { ZephyrexConfig, NavItemDefinition, RouteDefinition, ZephyrexClientExtension } from './types';
import { type PageSlots, PageSlotsProvider } from './PageSlots';
import { devWarning } from '@/lib/log';

interface ZephyrexContextValue {
  config: ZephyrexConfig;
  /** The routes of the extensions in force, and the app's own. */
  routes: RouteDefinition[];
  /** The routes of registered extensions the server doesn't run: shown as not available here. */
  unavailableRoutes: RouteDefinition[];
  navItems: NavItemDefinition[];
  /** The registered extensions in force (`useActiveExtensions`): every one until the server's list is known. */
  activeExtensions: ZephyrexClientExtension[];
}

const ZephyrexContext = createContext<ZephyrexContextValue | null>(null);

export function useZephyrexConfig(): ZephyrexContextValue {
  const ctx = useContext(ZephyrexContext);
  if (!ctx) {
    throw new Error('useZephyrexConfig must be used within a ZephyrexProvider');
  }
  return ctx;
}

function mergePageSlots(...slotSources: (PageSlots | undefined)[]): PageSlots {
  const merged: PageSlots = {};
  for (const source of slotSources) {
    if (!source) {
      continue;
    }
    for (const [page, slots] of Object.entries(source)) {
      merged[page] = [...(merged[page] ?? []), ...slots];
    }
  }
  return merged;
}

/** No extensions: one array, so an app without them hands its readers the same one every render. */
const NO_EXTENSIONS: ZephyrexClientExtension[] = [];
const NO_ROUTES: RouteDefinition[] = [];

/** Two routes on one path: the router renders the first, and the second is never reached. */
function warnOfSharedPaths(routes: readonly RouteDefinition[]): void {
  const seen = new Set<string>();
  for (const { path } of routes) {
    if (seen.has(path)) {
      devWarning(`Two routes share the path "${path}": only the first registered is reached.`);
    }
    seen.add(path);
  }
}

/**
 * The app's config, its API client, and what its extensions contribute. The client's context is
 * outermost, so the registries can ask the server which extensions it runs.
 */
export function ZephyrexProvider({ config, children }: { config: ZephyrexConfig; children: ReactNode }) {
  return (
    <ConfiguredClient baseUrl={config.server.baseUrl} accounts={config.auth?.enabled !== false}>
      <Registries config={config}>{children}</Registries>
    </ConfiguredClient>
  );
}

/**
 * Routes, nav items and page slots, from the extensions in force (`useActiveExtensions`): every
 * registered one until the server's list is known, then those it runs. An extension the server
 * doesn't run loses its nav items and slots, and its routes answer as not available here. Providers
 * wrap the page for every registered extension: one joining late would remount everything below.
 *
 * Each derived piece is made from its own inputs, so a config handed down again as a new but equal
 * object (an app building it inline) remakes none of them, and the page slots' readers render nothing.
 * The derived pieces share the config's context rather than a context of their own, by choice. A
 * split would spare the nav and route readers one render when the config is a new object (an inline
 * config, a change of the app's name or theme), at their current cost not worth a second context to
 * keep memoised. The budgets are providerFanout.test.tsx's: a new config, equal or not, renders each
 * config reader once; the page slots' readers only when the slots or extensions change.
 */
function Registries({ config, children }: { config: ZephyrexConfig; children: ReactNode }): ReactNode {
  const { pages, navItems: appNavItems, navOrder, navHidden, pageSlots: appPageSlots } = config;
  const registered = config.extensions ?? NO_EXTENSIONS;
  const { active } = useActiveExtensions(registered);

  const routes = useMemo(() => [...(pages ?? []), ...active.flatMap((ext) => ext.pages ?? [])], [pages, active]);
  useEffect(() => {
    warnOfSharedPaths(routes);
  }, [routes]);
  const unavailableRoutes = useMemo(
    () =>
      active === registered
        ? NO_ROUTES
        : registered.filter((ext) => !active.includes(ext)).flatMap((ext) => ext.pages ?? []),
    [registered, active],
  );
  const navItems = useMemo(
    () =>
      orderNav([...(appNavItems ?? []), ...active.flatMap((ext) => ext.navItems ?? [])], {
        order: navOrder,
        hidden: navHidden,
      }),
    [appNavItems, active, navOrder, navHidden],
  );
  const value = useMemo<ZephyrexContextValue>(
    () => ({ config, routes, unavailableRoutes, navItems, activeExtensions: active }),
    [config, routes, unavailableRoutes, navItems, active],
  );

  const pageSlots = useMemo(
    () => mergePageSlots(appPageSlots, ...active.map((ext) => ext.pageSlots)),
    [appPageSlots, active],
  );

  let tree: ReactNode = children;
  for (const Provider of registered.flatMap((ext) => ext.providers ?? [])) {
    tree = <Provider>{tree}</Provider>;
  }

  return (
    <ZephyrexContext value={value}>
      <PageSlotsProvider slots={pageSlots}>{tree}</PageSlotsProvider>
    </ZephyrexContext>
  );
}
