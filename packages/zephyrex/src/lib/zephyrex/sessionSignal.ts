// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * When the browser's session may have changed, for `useSyncExternalStore`: the session hooks read
 * the cookie afresh on each notice, and a component (memoised or not) re-renders only if what it
 * reads changed. Without a notice, a sign-in that leaves the page where it is re-rendered nothing
 * that a parent's render didn't reach.
 *
 * Notices come from:
 * - this tab's sign-in and sign-out: they dispatch {@link SESSION_CHANGED_EVENT} on `window` (an
 *   event, so @zephyrex/auth fires it without importing zephyrex), or call {@link notifySessionChanged};
 * - a 401 from the API, which ends the session (the server clears its cookies with the answer);
 * - the cookie itself changing, from this tab or another, where the browser reports it
 *   (`cookieStore` change events);
 * - elsewhere, the tab coming back into view or focus, the moment another tab's sign-in or
 *   sign-out can first matter to this one.
 */

/** Dispatched on `window` when this tab signs in or out. */
export const SESSION_CHANGED_EVENT = 'zephyrex:session-changed';

/** Tell every session reader on the page to look again. */
export function notifySessionChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
  }
}

/** The Cookie Store API's change events, where the browser has them. */
function cookieChanges(): EventTarget | null {
  if (typeof window === 'undefined' || !('cookieStore' in window)) {
    return null;
  }
  const store = window.cookieStore;
  return store instanceof EventTarget ? store : null;
}

/** Calls `onChange` whenever the session may have changed; returns the unsubscribe. */
export function subscribeToSession(onChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  const stop = new AbortController();
  const options = { signal: stop.signal };
  window.addEventListener(SESSION_CHANGED_EVENT, onChange, options);
  window.addEventListener('focus', onChange, options);
  document.addEventListener('visibilitychange', onChange, options);
  cookieChanges()?.addEventListener('change', onChange, options);
  return () => {
    stop.abort();
  };
}
