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
 * there is no session to ask with. Until the read succeeds only the extensions that need no server
 * half are active, so every server extension's pages, nav items, tabs and slots are missing: the
 * shell shows this (LoadProblem with `retry`), rather than leaving them gone without a word.
 */
export function useExtensionsProblem(): ExtensionsProblem | null {
  const { data, error, mutate } = useServerExtensions();
  return useMemo(
    () => (data === undefined && error !== undefined ? { error, retry: async () => mutate() } : null),
    [data, error, mutate],
  );
}

export function useActiveExtensions(registeredExtensions: ZephyrexClientExtension[]): {
  active: ZephyrexClientExtension[];
  loading: boolean;
} {
  const { data: serverExtensions, isLoading } = useServerExtensions();

  // Until the server says which extensions it runs (or with no session to ask), only the client
  // extensions that need no server extension are active.
  const active = useMemo(() => {
    if (serverExtensions === undefined) {
      return registeredExtensions.filter((ext) => ext.serverExtension === undefined);
    }
    const serverNames = new Set(serverExtensions.map((e) => e.name));
    return registeredExtensions.filter((ext) => ext.serverExtension === undefined || serverNames.has(ext.serverExtension));
  }, [registeredExtensions, serverExtensions]);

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
