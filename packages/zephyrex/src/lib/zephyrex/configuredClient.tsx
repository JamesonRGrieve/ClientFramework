// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { ZephyrexClient } from './client';

/**
 * The app's API client, on a context of its own: made once per base URL, so a config handed down
 * again (an equal object, or one changed elsewhere) re-renders none of the data hooks that read it.
 * Beside it, whether the app has accounts at all, which decides whether a signed-out page may ask.
 * ZephyrexProvider puts it outermost, so its own registries can read the server's extensions.
 */
interface ConfiguredClientValue {
  client: ZephyrexClient;
  accounts: boolean;
}

const ClientOfConfig = createContext<ConfiguredClientValue | null>(null);

export function ConfiguredClient({
  baseUrl,
  accounts,
  children,
}: {
  baseUrl: string;
  accounts: boolean;
  children: ReactNode;
}): ReactNode {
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
