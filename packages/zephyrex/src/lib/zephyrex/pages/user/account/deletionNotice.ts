// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useSyncExternalStore } from 'react';

/** Per eraser, until when (ISO 8601) or `forever`: the shape of useProfile's `Retained`. */
type Kept = Readonly<Record<string, string>>;

/**
 * What the server kept when this tab's user deleted their account, held outside React.
 *
 * Deleting an account ends its session (the server expires the cookies with its answer), and
 * `SessionScope` starts the page below it again on a new request cache when a session ends. Kept in
 * the account page's own state, the outcome went with that remount: the page came back signed out
 * and said the account could not be loaded, never what was kept. Here it outlives the remount, until
 * someone signs in again or the page reloads.
 */
let kept: Kept | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Records the outcome of this tab's account deletion. */
export function rememberDeletion(retained: Kept): void {
  kept = retained;
  emit();
}

/** Clears it: a session has begun, so the page belongs to an account that exists. */
export function forgetDeletion(): void {
  if (kept !== null) {
    kept = null;
    emit();
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

const current = (): Kept | null => kept;
const noneOnServer = (): null => null;

/** What the server kept when this tab deleted its account, or null when it hasn't. */
export function useDeletionNotice(): Kept | null {
  return useSyncExternalStore(subscribe, current, noneOnServer);
}
