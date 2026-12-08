// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useMemo } from 'react';
import type { ZephyrexClientExtension } from './types';
import { useServerExtensions } from './hooks';

/** Why the server's extensions could not be read, and how to read them again. */
export interface ExtensionsProblem {
  error: Error;
  retry: () => Promise<unknown>;
}

/**
 * The failed read of the server's extensions, or null while it loads, once it has loaded, and when
 * there is no session to ask with. Until the read succeeds every registered extension stays active
 * (`useActiveExtensions`), unconfirmed: one the server doesn't run keeps its pages, nav items and
 * sections, whose reads then fail. The shell shows this (LoadProblem with `retry`), rather than
 * leaving the list unconfirmed without a word.
 */
export function useExtensionsProblem(): ExtensionsProblem | null {
  const { data, error, mutate } = useServerExtensions();
  return useMemo(
    () => (data === undefined && error !== undefined ? { error, retry: async () => mutate() } : null),
    [data, error, mutate],
  );
}

/**
 * The extensions in force, from those registered and the server's list (undefined while unknown):
 * every registered one until the list is known, so nothing pops in on the first load; then those
 * that need no server half or whose server half the server runs. All of them, as the same array,
 * when the list drops none, so its readers keep what they made from it.
 */
function activeOf(
  registered: ZephyrexClientExtension[],
  serverExtensions: readonly { name: string }[] | undefined,
): ZephyrexClientExtension[] {
  if (serverExtensions === undefined) {
    return registered;
  }
  const running = new Set(serverExtensions.map((ext) => ext.name));
  const active = registered.filter((ext) => ext.serverExtension === undefined || running.has(ext.serverExtension));
  return active.length === registered.length ? registered : active;
}

/**
 * The registered extensions in force (`activeOf`), for every registry: pages, nav items, page
 * slots, account-page sections and team sections. Providers and middleware are not filtered: a
 * provider joining late would remount the page, and middleware runs on the server, without the list.
 */
export function useActiveExtensions(registeredExtensions: ZephyrexClientExtension[]): {
  active: ZephyrexClientExtension[];
  loading: boolean;
} {
  const { data: serverExtensions, isLoading } = useServerExtensions();
  const active = useMemo(() => activeOf(registeredExtensions, serverExtensions), [registeredExtensions, serverExtensions]);

  return { active, loading: isLoading };
}

export function AutoSettingsPanel({ extensionName }: { extensionName: string }) {
  return (
    <div className='p-4'>
      <h3 className='text-lg font-semibold mb-2'>{extensionName} Settings</h3>
      <p className='text-sm text-muted-foreground'>Configure {extensionName} via the server API settings endpoint.</p>
    </div>
  );
}
