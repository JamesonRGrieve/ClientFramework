// SPDX-License-Identifier: AGPL-3.0-or-later
import { CSRF_COOKIE } from '@zephyrex/auth';
import { getCookie } from 'cookies-next/client';
import type { Cache as SwrCache, State } from 'swr';

/**
 * Who this browser's session belongs to, as far as a page can tell: the readable CSRF cookie the
 * server sets beside the HttpOnly session at sign-in, and only then (no refresh rewrites it), so it
 * changes exactly when someone signs in or out. Empty signed out, and on the server.
 */
export function sessionIdentity(): string {
  if (typeof document === 'undefined') {
    return '';
  }
  const token = getCookie(CSRF_COOKIE);
  return typeof token === 'string' ? token : '';
}

/**
 * A request cache that holds one session's answers. Made signed out, it belongs to the first session
 * that signs in. Once it belongs to one, it answers nothing and keeps nothing while another session
 * (or none) is current: no frame can show one account's answers to the next, and an answer asked for
 * before a switch, landing after it, is dropped. `SessionScope` replaces it at the switch.
 */
export function sessionCache(): SwrCache {
  const entries = new Map<string, State>();
  let owner = sessionIdentity();
  const ours = (): boolean => {
    const now = sessionIdentity();
    if (owner === '' && now !== '') {
      owner = now;
    }
    return now === owner;
  };
  return {
    keys: () => (ours() ? entries.keys() : new Map<string, State>().keys()),
    get: (key) => (ours() ? entries.get(key) : undefined),
    set: (key, value): void => {
      if (ours()) {
        entries.set(key, value);
      }
    },
    delete: (key): void => {
      entries.delete(key);
    },
  };
}
