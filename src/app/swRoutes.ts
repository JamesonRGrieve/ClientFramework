// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  type PrecacheFallbackEntry,
  type HandlerDidErrorCallbackParam,
  NetworkOnly,
  type RouteMatchCallbackOptions,
  type RuntimeCaching,
} from 'serwist';
import type { JsonValue } from 'zephyrex';

/**
 * Whether `pathname` is the API's: `/v1/…` or `/graphql`. The middleware proxies both to API_URI
 * on the app's own origin (server.baseUrl ''), and an app whose baseUrl names another origin serves
 * the same paths there.
 */
function isApiPath(pathname: string): boolean {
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

/**
 * Whether `request` asks for a page: a navigation (`mode` `navigate`), or the App Router's fetch of
 * a page's server render (the `RSC` header, or the `_rsc` search parameter it adds).
 */
function isPageRequest(request: Request, url: URL): boolean {
  return request.mode === 'navigate' || request.headers.get('RSC') === '1' || url.searchParams.has('_rsc');
}

/**
 * The app's pages never go into a cache either. A page's server render carries the signed-in
 * user's data, and serwist's defaults keep it (pages, pages-rsc, pages-rsc-prefetch, or "others" for
 * a navigation) for a day, so on a shared device it would outlive sign-out and be served offline to
 * whoever opens the page. Offline, a navigation gets the precached `OFFLINE_PAGE` instead (sw.ts).
 * Static assets, images, fonts and `_next/data` stay with the defaults.
 */
export const pageNetworkOnly: RuntimeCaching = {
  matcher: ({ url, request, sameOrigin }: RouteMatchCallbackOptions) => sameOrigin && isPageRequest(request, url),
  handler: new NetworkOnly(),
};

/** The page a navigation gets when the network is down: static, precached at build (next.config.js). */
export const OFFLINE_PAGE = '/~offline';

/** serwist's fallback for a document the network could not fetch: `OFFLINE_PAGE`. */
export const offlineFallback: PrecacheFallbackEntry = {
  url: OFFLINE_PAGE,
  matcher: ({ request }: HandlerDidErrorCallbackParam) => request.destination === 'document',
};

/** `defaults` with the API and page rules ahead of them: the first rule that matches a request handles it. */
export function withNetworkOnly(defaults: readonly RuntimeCaching[]): RuntimeCaching[] {
  return [apiNetworkOnly, pageNetworkOnly, ...defaults];
}

/**
 * The caches the defaults could have filled with the API's reads or a page's server render before
 * `apiNetworkOnly` and `pageNetworkOnly` existed: "others" (same origin), "apis" (same-origin `/api/`),
 * "cross-origin" (a baseUrl elsewhere), and the page caches (HTML, RSC and RSC prefetch).
 */
export const SIGNED_IN_CACHES: readonly string[] = [
  'others',
  'apis',
  'cross-origin',
  'pages',
  'pages-rsc',
  'pages-rsc-prefetch',
];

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
