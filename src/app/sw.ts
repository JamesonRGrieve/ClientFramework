// SPDX-License-Identifier: AGPL-3.0-or-later
import { defaultCache } from '@serwist/next/worker';
import { type PrecacheEntry, Serwist, type SerwistGlobalConfig } from 'serwist';
import type { JsonValue } from 'zephyrex';
import { isSignedOutMessage, isSignOut, offlineFallback, SIGNED_IN_CACHES, withNetworkOnly } from './swRoutes';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

/**
 * An activate, fetch or message event: it can keep the worker alive for a promise, a fetch carries
 * its request and a message what the page posted.
 */
type WaitableEvent = Event & { waitUntil: (work: Promise<unknown>) => void; request?: Request; data?: JsonValue };

declare const self: WorkerGlobalScope & {
  __SW_MANIFEST: Array<{ url: string; revision: string | null }>;
  location: { origin: string };
  addEventListener: (type: 'activate' | 'fetch' | 'message', listener: (event: WaitableEvent) => void) => void;
};

/** Empties the caches that may hold the signed-in user's API reads or pages. */
async function dropSignedInCaches(): Promise<void> {
  await Promise.all(SIGNED_IN_CACHES.map(async (name) => caches.delete(name)));
}

// Entries an older worker wrote before the API rule existed go when this one takes over.
self.addEventListener('activate', (event) => {
  event.waitUntil(dropSignedInCaches());
});

// Signing out leaves nothing of the user's behind. Registered before serwist's own fetch handler,
// which still answers the request.
self.addEventListener('fetch', (event) => {
  if (event.request !== undefined && isSignOut(new URL(event.request.url), self.location.origin)) {
    event.waitUntil(dropSignedInCaches());
  }
});

// A sign-out that never reaches the sign-out page (an API call, an expired session) says so by message.
self.addEventListener('message', (event) => {
  if (isSignedOutMessage(event.data)) {
    event.waitUntil(dropSignedInCaches());
  }
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  // The API's reads and the app's pages go to the network only; serwist's defaults would keep them
  // (swRoutes.ts). A navigation the network fails gets the precached offline page.
  runtimeCaching: withNetworkOnly(defaultCache),
  fallbacks: { entries: [offlineFallback] },
});

serwist.addEventListeners();
