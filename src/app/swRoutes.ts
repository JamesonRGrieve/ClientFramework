// SPDX-License-Identifier: AGPL-3.0-or-later
import { NetworkOnly, type RouteMatchCallbackOptions, type RuntimeCaching } from 'serwist';
import type { JsonValue } from 'zephyrex';

/**
 * Whether `pathname` is the API's: `/v1/…` or `/graphql`. The middleware proxies both to API_URI
 * on the app's own origin (server.baseUrl ''), and an app whose baseUrl names another origin serves
 * the same paths there.
 */
export function isApiPath(pathname: string): boolean {
  return pathname === '/v1' || pathname.startsWith('/v1/') || pathname === '/graphql' || pathname.startsWith('/graphql/');
}

/**
 * The API's reads never go into a cache. serwist's defaultCache, in production, keeps every
 * same-origin GET outside `/api/` in its NetworkFirst "others" cache for a day, and every
 * cross-origin GET in "cross-origin" for an hour, whatever the response's Cache-Control says. So
 * without this rule the signed-in user's own data (`/v1/user`, their notifications, the export at
 * `/v1/privacy/export`) stays in Cache Storage after they sign out, and NetworkFirst answers from it
 * when the network fails. Matched on the path at any origin, so it covers a baseUrl on another one.
 */
export const apiNetworkOnly: RuntimeCaching = {
  matcher: ({ url }: RouteMatchCallbackOptions) => isApiPath(url.pathname),
  handler: new NetworkOnly(),
};

/** `defaults` with the API rule ahead of them: the first rule that matches a request handles it. */
export function withApiNetworkOnly(defaults: readonly RuntimeCaching[]): RuntimeCaching[] {
  return [apiNetworkOnly, ...defaults];
}

/**
 * The caches the defaults could have filled with the API's reads before `apiNetworkOnly` existed:
 * "others" (same origin), "apis" (same-origin `/api/`) and "cross-origin" (a baseUrl elsewhere).
 */
export const SIGNED_IN_CACHES: readonly string[] = ['others', 'apis', 'cross-origin'];

/**
 * What a page posts to its worker (`navigator.serviceWorker.controller.postMessage`) when the user
 * signs out without passing the sign-out page: an API call, or a session found expired.
 */
export const SIGNED_OUT_MESSAGE = { type: 'zephyrex:signed-out' } as const;

/** Whether a message a page posted to the worker says the user signed out. */
export function isSignedOutMessage(data: JsonValue | undefined): boolean {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return false;
  }
  return new Map(Object.entries(data)).get('type') === SIGNED_OUT_MESSAGE.type;
}

/**
 * Whether `url` is the app's sign-out page (`<authPath>/logout`, `/user/logout` by default), on the
 * app's own origin. The shell signs out by going there (NavUser, the account page), so the worker
 * sees the request whether it is a full navigation or the router's RSC fetch.
 */
export function isSignOut(url: URL, origin: string): boolean {
  return url.origin === origin && url.pathname.endsWith('/logout');
}
