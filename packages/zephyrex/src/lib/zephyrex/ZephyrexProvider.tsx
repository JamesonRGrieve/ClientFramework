// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { ZephyrexClient } from './client';
import { orderNav } from './navOrder';
import type { ZephyrexConfig, NavItemDefinition, RouteDefinition, ZephyrexClientExtension } from './types';
import { type PageSlots, PageSlotsProvider } from './PageSlots';

interface ZephyrexContextValue {
  config: ZephyrexConfig;
  routes: RouteDefinition[];
  navItems: NavItemDefinition[];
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

export function ZephyrexProvider({ config, children }: { config: ZephyrexConfig; children: ReactNode }) {
  const value = useMemo<ZephyrexContextValue>(() => {
    const extensions = config.extensions ?? [];
    const extensionRoutes = extensions.flatMap((ext) => ext.pages ?? []);
    const extensionNavItems = extensions.flatMap((ext) => ext.navItems ?? []);

    return {
      config,
      routes: [...(config.pages ?? []), ...extensionRoutes],
      navItems: orderNav([...(config.navItems ?? []), ...extensionNavItems], {
        order: config.navOrder,
        hidden: config.navHidden,
      }),
      activeExtensions: extensions,
    };
  }, [config]);

  const pageSlots = useMemo(
    () => mergePageSlots(config.pageSlots, ...(config.extensions ?? []).map((ext) => ext.pageSlots)),
    [config],
  );

  let tree: ReactNode = children;

  const extensionProviders = (config.extensions ?? []).flatMap((ext) => ext.providers ?? []);
  for (const Provider of extensionProviders) {
    tree = <Provider>{tree}</Provider>;
  }

  return (
    <ZephyrexContext value={value}>
      <ConfiguredClient baseUrl={config.server.baseUrl} accounts={config.auth?.enabled !== false}>
        <PageSlotsProvider slots={pageSlots}>{tree}</PageSlotsProvider>
      </ConfiguredClient>
    </ZephyrexContext>
  );
}

/**
 * The app's API client, on a context of its own: made once per base URL, so a config handed down
 * again (an equal object, or one changed elsewhere) re-renders none of the data hooks that read it.
 * Beside it, whether the app has accounts at all, which decides whether a signed-out page may ask.
 */
interface ConfiguredClientValue {
  client: ZephyrexClient;
  accounts: boolean;
}

const ClientOfConfig = createContext<ConfiguredClientValue | null>(null);

function ConfiguredClient({ baseUrl, accounts, children }: { baseUrl: string; accounts: boolean; children: ReactNode }) {
  const value = useMemo(() => ({ client: new ZephyrexClient({ baseUrl }), accounts }), [baseUrl, accounts]);
  return <ClientOfConfig value={value}>{children}</ClientOfConfig>;
}

/** The client for the app's configured base URL (see `useClient`, which a ClientProvider overrides). */
export function useConfiguredClient(): ZephyrexClient {
  const configured = useContext(ClientOfConfig);
  if (!configured) {
    throw new Error('useClient must be used within a ZephyrexProvider');
  }
  return configured.client;
}

/**
 * Whether the app has accounts (`auth.enabled` is not false). Outside a ZephyrexProvider it has, so
 * a hook rendered alone still waits for a session.
 */
export function useHasAccounts(): boolean {
  return useContext(ClientOfConfig)?.accounts ?? true;
}
