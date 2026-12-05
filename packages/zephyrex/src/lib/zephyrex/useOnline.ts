// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
};

const browserOnline = (): boolean => navigator.onLine;
const onlineOnServer = (): boolean => true;

/**
 * Whether the browser says it is online. The server renders online, and hydration does too before
 * the browser's own answer, so an offline page hydrates without a mismatch.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, browserOnline, onlineOnServer);
}
