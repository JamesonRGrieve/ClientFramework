// SPDX-License-Identifier: AGPL-3.0-or-later
import { createAuthMiddleware } from '@zephyrex/auth/auth.middleware';
import { NextResponse, type NextRequest } from 'next/server.js';
import { accountsEnabled, DEFAULT_AUTH_PATH } from './authPath';
import { checkCspSources, type CspFeatures, cspFor, mintNonce, upgradesInsecure } from './contentSecurityPolicy';
import { PUBLIC_ENV_COOKIE, PUBLIC_ENV_HOST_COOKIE, publicEnvCookieValue, runtimePublicEnv } from './publicEnv';
import { sessionOnlyAuthPaths } from './pages/user/authPagesConfig';
import { type LegacySecurityKeys, type ResolvedSecurity, securityConfig } from './securityConfig';
import { securityHeaders } from './securityHeaders';
import { type SignupGate, signupDecision, signupGateFromEnv } from './signupGate';
import type { MiddlewareHook, ZephyrexClientExtension, ZephyrexConfig } from './types';
import { ROBOTS_TXT_PATH, robotsTxt, SECURITY_TXT_PATH, securityTxt } from './wellKnown';

/** An app that builds its own gate (to log it, say) reads the environment the way this does. */
export { type RegistrationMode, type SignupGate, signupGateFromEnv } from './signupGate';

const ABSOLUTE_URL = /^https?:\/\//;

/**
 * Where the Next server reaches the API: `server.upstreamUrl`, else `API_URI` from the runtime
 * environment, else `server.fallbackUpstreamUrl`, with no trailing slash. An empty value (an `.env`
 * that ships `API_URI=`) counts as unset. `''` when none is set.
 */
export function upstreamFor({ server }: Pick<ZephyrexConfig, 'server'>): string {
  const candidates = [server.upstreamUrl, process.env.API_URI, server.fallbackUpstreamUrl];
  return (candidates.map((value) => value?.trim() ?? '').find((value) => value !== '') ?? '').replace(/\/$/, '');
}

/**
 * Where the Next server reaches the API: the upstream (`upstreamFor`), else an absolute `baseUrl`. It
 * is never taken from the request (its Host header is the client's to choose, and session checks
 * send the user's cookie there), so a same-origin `baseUrl` needs an upstream.
 */
export function apiBaseFor({ server }: Pick<ZephyrexConfig, 'server'>): string {
  const upstream = upstreamFor({ server });
  const base = upstream === '' ? server.baseUrl.replace(/\/$/, '') : upstream;
  if (!ABSOLUTE_URL.test(base)) {
    throw new Error(
      `ZephyrexConfig.server.upstreamUrl is required when baseUrl is same-origin ('${server.baseUrl}'): it is where the Next server reaches the API. Set it, API_URI at runtime, or server.fallbackUpstreamUrl.`,
    );
  }
  return base;
}

/**
 * The session guard for `config`: private routes, the account page and the extensions' auth pages
 * that need a signed-in user need a live session.
 */
export const authHookFor = (config: Pick<ZephyrexConfig, 'server' | 'auth' | 'extensions'>): MiddlewareHook =>
  createAuthMiddleware({
    authPath: config.auth?.authPath ?? DEFAULT_AUTH_PATH,
    apiBase: apiBaseFor(config),
    privateRoutes: [...privateRoutesOf(config), ...sessionOnlyAuthPaths(config)],
    landingOnly: config.auth?.landingOnly ?? false,
  });

/** Path prefixes that need a signed-in user: the app's `auth.privateRoutes` and each registered extension's own. */
function privateRoutesFor({ auth, extensions = [] }: Pick<ZephyrexConfig, 'auth' | 'extensions'>): string[] {
  return [...new Set([...(auth?.privateRoutes ?? []), ...extensions.flatMap((ext) => ext.privateRoutes ?? [])])];
}

/**
 * The private routes, refused at start unless each is a path: a request's pathname always starts
 * with '/', so an entry like 'team' would guard nothing.
 */
function privateRoutesOf(config: Pick<ZephyrexConfig, 'auth' | 'extensions'>): readonly string[] {
  const sources = [
    { from: 'auth.privateRoutes', routes: config.auth?.privateRoutes ?? [] },
    ...(config.extensions ?? []).map((ext) => ({
      from: `extension '${ext.name}' privateRoutes`,
      routes: ext.privateRoutes ?? [],
    })),
  ];
  for (const { from, routes } of sources) {
    const bad = routes.find((route) => !route.startsWith('/'));
    if (bad !== undefined) {
      throw new Error(`${from} entry ${JSON.stringify(bad)} must be a path starting with '/'; it would guard nothing.`);
    }
  }
  return privateRoutesFor(config);
}

/**
 * The API paths a same-origin app serves, under its relative `baseUrl` ('' or '/api'): a prefix
 * when it ends in '/', else that exact path. The server's liveness probe is exact, so `/health` and
 * everything under it stay the app's own (the health extension's pages). `/readyz` is never proxied:
 * its failure body names internal problems (a provider down, the database, credentials), so it is
 * probed on the server itself, from inside the network.
 */
const API_PATHS = ['/v1/', '/graphql', '/healthz'];

/**
 * The proxy to the API for a same-origin app: `/v1/*` and `/graphql` (under a relative `baseUrl`) go
 * to the upstream (`upstreamFor`, read at runtime). A next.config rewrite would be fixed at build,
 * so one build could not reach a dev and a prod API. None for an absolute `baseUrl`, with no upstream, or with `proxyApi`
 * false (an app that answers those paths itself).
 *
 * The middleware only proxies what its matcher sends it. An app whose `proxy.ts` (or `middleware.ts`)
 * exports a `config.matcher` that leaves out `api` (the common `/((?!api|_next/static|…).*)`) must
 * add the API paths, `['/v1/:path*', '/graphql', …]` or under its base `'/api/v1/:path*'`, when it
 * drops its next.config rewrites, or every API call 404s (rpg-ai build77 dev, 2026-11-25). Next reads
 * the matcher statically from the app's own file, so the framework cannot supply or check it.
 */
export function apiProxyFor({ server }: Pick<ZephyrexConfig, 'server'>): ((url: URL) => URL | undefined) | undefined {
  const prefix = server.baseUrl.replace(/\/$/, '');
  const upstream = upstreamFor({ server });
  if (server.proxyApi === false || ABSOLUTE_URL.test(prefix) || !ABSOLUTE_URL.test(upstream)) {
    return undefined;
  }
  return (url) => {
    if (!url.pathname.startsWith(`${prefix}/`)) {
      return undefined;
    }
    const path = url.pathname.slice(prefix.length);
    const api = API_PATHS.some((root) => (root.endsWith('/') ? path.startsWith(root) : path === root));
    return api ? new URL(`${upstream}${path}${url.search}`) : undefined;
  };
}

/** The request header that carries this response's CSP nonce to server components. */
export const NONCE_HEADER = 'x-nonce';
const CSP_HEADER = 'Content-Security-Policy';
/** The page's path, on the request for the app's layouts to read; never sent to the browser. */
export const PATHNAME_HEADER = 'x-next-pathname';
/** Next's own not-found page: rendered at this path, it answers 404. */
const NOT_FOUND_ROUTE = '/_not-found';

/**
 * The request headers only the middleware may set: the app reads its nonce and path from them, and
 * Next reads the nonce from the request's CSP. Whatever a client sends under these names is dropped
 * before anything runs, and every request that goes on to the app carries the middleware's own.
 */
const OWN_REQUEST_HEADERS = [NONCE_HEADER, CSP_HEADER.toLowerCase(), PATHNAME_HEADER];

/** Next's middleware protocol: the request headers a continuing response gives the app (all of them). */
const OVERRIDE_HEADERS = 'x-middleware-override-headers';
const REQUEST_HEADER_PREFIX = 'x-middleware-request-';

/**
 * Makes a response that goes on to a page (continues, or rewrites) carry `request`'s values for the
 * middleware's own headers, whoever built it: a hook's bare `NextResponse.next()` would otherwise pass
 * the client's request on as it came. A hook's own request overrides are kept, but not for these.
 */
function carryOwnHeaders(response: NextResponse, requestHeaders: () => Headers): void {
  if (!response.headers.has('x-middleware-next') && !response.headers.has('x-middleware-rewrite')) {
    return;
  }
  const request = requestHeaders();
  const listed = response.headers.get(OVERRIDE_HEADERS);
  const carried = listed === null ? [...request.keys()] : OWN_REQUEST_HEADERS;
  for (const name of carried) {
    response.headers.set(`${REQUEST_HEADER_PREFIX}${name}`, request.get(name) ?? '');
  }
  const names = new Set([...(listed === null ? [] : listed.split(',').map((name) => name.trim())), ...carried]);
  response.headers.set(OVERRIDE_HEADERS, [...names].join(','));
}

/**
 * The third-party features the policy lets in: reCAPTCHA once a site key is set, and Gravatar and
 * markdown's remote media unless the app turns them off. An app without accounts shows neither
 * sign-in pages nor a user's picture.
 */
function cspFeaturesFor(config: Pick<ZephyrexConfig, 'auth'>, security: ResolvedSecurity): CspFeatures {
  const accounts = accountsEnabled(config);
  return {
    recaptcha: accounts && (config.auth?.recaptchaSiteKey ?? '') !== '',
    gravatar: accounts && security.gravatar,
    remoteMedia: security.remoteMedia,
  };
}

/**
 * The plain-text files the middleware answers itself, by path: security.txt when the app names a
 * contact, robots.txt when it opts in. Built once, when the server starts.
 */
function wellKnownFiles(
  { securityTxt: txt, robotsTxt: robots }: ResolvedSecurity,
  privateRoutes: readonly string[] | undefined,
  /** Unset in a build without NEXT_PUBLIC_APP_URI (tests), whatever its type says. */
  appUri: string | undefined,
): Map<string, string> {
  const origin = (appUri ?? '').replace(/\/$/, '');
  const files = new Map<string, string>();
  if (txt !== undefined) {
    files.set(SECURITY_TXT_PATH, securityTxt({ ...txt, origin, now: new Date() }));
  }
  if (robots !== undefined) {
    const sitemap = robots.sitemap && origin !== '' ? `${origin}/sitemap.xml` : undefined;
    files.set(ROBOTS_TXT_PATH, robotsTxt({ privateRoutes, sitemap }));
  }
  return files;
}

type MiddlewareConfig = Pick<ZephyrexConfig, 'server' | 'auth' | 'extensions' | 'runtimeEnv' | 'security'> &
  LegacySecurityKeys;

/**
 * The Content-Security-Policy for a nonce, worked out once but for the nonce. Every source the app or
 * an extension adds is checked here, naming its owner, so a bad one stops the server at start.
 */
function policyBuilder(
  config: MiddlewareConfig,
  security: ResolvedSecurity,
  development: boolean,
  upgradeInsecure: boolean,
): (nonce: string) => string {
  const owned = [
    ...(config.extensions ?? []).map((ext) => ({ from: `extension '${ext.name}'`, layer: ext.contentSecurityPolicy })),
    { from: "the app's config", layer: security.csp },
  ];
  const additions = owned.flatMap(({ from, layer }) => {
    if (layer === undefined) {
      return [];
    }
    checkCspSources(layer, from);
    return [layer];
  });
  return cspFor({ development, upgradeInsecure, features: cspFeaturesFor(config, security), additions });
}

/**
 * The browser's copy of the instance's public values, refreshed when they change. Over https it is a
 * __Host- cookie, which a sibling subdomain cannot set (it would otherwise feed the browser its own
 * origin and cookie domain); plain http, a dev machine or an e2e run, keeps the plain name. Over https
 * the plain copy this middleware set before is cleared; one a subdomain set can't be cleared from here.
 */
function refreshEnvCookie(req: NextRequest, response: NextResponse, publicCookie: string): void {
  const https = req.nextUrl.protocol === 'https:';
  const envCookie = https ? PUBLIC_ENV_HOST_COOKIE : PUBLIC_ENV_COOKIE;
  if (req.cookies.get(envCookie)?.value !== publicCookie) {
    response.cookies.set(envCookie, publicCookie, { path: '/', sameSite: 'lax', secure: https });
  }
  if (https && req.cookies.has(PUBLIC_ENV_COOKIE)) {
    response.cookies.delete(PUBLIC_ENV_COOKIE);
  }
}

/**
 * The headers a request carries on to a page, so Next stamps the nonce and the app reads its path:
 * built on first use, and only for a response that goes on to a page.
 */
function pageRequestHeaders(req: NextRequest, nonce: string, policy: string): () => Headers {
  let headers: Headers | undefined;
  return () => {
    if (headers === undefined) {
      headers = new Headers(req.headers);
      headers.set(NONCE_HEADER, nonce);
      headers.set(CSP_HEADER, policy);
      headers.set(PATHNAME_HEADER, req.nextUrl.pathname);
    }
    return headers;
  };
}

/**
 * Next.js middleware that first turns the sign-up page away when sign-up is closed, or sends it to the
 * welcome page under single sign-on (`REGISTRATION_MODE`, see signupGate), then runs the session guard, then any app hooks, then every extension's
 * hooks, in that order. The first hook that activates answers the request; otherwise the request
 * continues. Every response carries a Content-Security-Policy with a fresh nonce, which the
 * continuing request also carries so Next stamps it on its own scripts, and the security headers
 * (securityHeaders: nosniff, framing, referrer, Permissions-Policy, HSTS in production). The page's
 * path reaches the app as the request's `x-next-pathname`, never in the response.
 */
export function createMiddleware(
  config: MiddlewareConfig,
  options?: {
    hooks?: MiddlewareHook[];
    builtinHooks?: readonly MiddlewareHook[];
    /** Sign-up's mode and where it is sent while closed; read from the environment by default. */
    signupGate?: SignupGate;
  },
): (req: NextRequest) => Promise<NextResponse> {
  const hooks = [
    // An app without accounts has no session to guard (and may have no API to check one against).
    ...(options?.builtinHooks ?? (accountsEnabled(config) ? [authHookFor(config)] : [])),
    ...(options?.hooks ?? []),
    ...(config.extensions ?? []).flatMap((ext: ZephyrexClientExtension) => ext.middleware ?? []),
  ];
  // An app without accounts has no sign-up page to guard.
  const gate = accountsEnabled(config) ? (options?.signupGate ?? signupGateFromEnv()) : undefined;
  const authPath = config.auth?.authPath ?? DEFAULT_AUTH_PATH;
  const security = securityConfig(config);
  const development = process.env.NODE_ENV !== 'production';
  // The instance's public values, from runtime env when the server starts (see publicEnv), so one
  // build serves prod and dev; the build's own APP_URI is the fallback.
  const publicValues = runtimePublicEnv(config.runtimeEnv);
  const publicCookie = publicEnvCookieValue(publicValues);
  const appUri = publicValues['APP_URI'] ?? process.env.NEXT_PUBLIC_APP_URI;
  const proxyTo = apiProxyFor(config);
  const pageHeaders = securityHeaders(security.headers, { production: !development });
  const noReferrer = (config.extensions ?? []).flatMap((ext: ZephyrexClientExtension) => ext.noReferrerRoutes ?? []);
  /** Whether `pathname` is one of `prefix`'s pages: the prefix itself, or a path below it. */
  const under = (pathname: string, prefix: string): boolean => pathname === prefix || pathname.startsWith(`${prefix}/`);
  // The files every site is asked for, fixed when the server starts (security.txt's Expires with it).
  const wellKnown = wellKnownFiles(security, privateRoutesFor(config), appUri);
  const policyFor = policyBuilder(config, security, development, upgradesInsecure(development, appUri));

  return async function middleware(req: NextRequest): Promise<NextResponse> {
    // Never the client's: dropped before any hook reads the request, and before it is passed on.
    for (const name of OWN_REQUEST_HEADERS) {
      req.headers.delete(name);
    }
    // The API answers for itself: proxied before the page's nonce, headers, gates and hooks.
    const upstream = proxyTo?.(req.nextUrl);
    if (upstream !== undefined) {
      return NextResponse.rewrite(upstream, { request: { headers: new Headers(req.headers) } });
    }
    const nonce = mintNonce();
    const policy = policyFor(nonce);
    const requestHeaders = pageRequestHeaders(req, nonce, policy);
    const finish = (response: NextResponse): NextResponse => {
      carryOwnHeaders(response, requestHeaders);
      response.headers.set(CSP_HEADER, policy);
      for (const [name, value] of pageHeaders) {
        response.headers.set(name, value);
      }
      if (noReferrer.some((prefix) => under(req.nextUrl.pathname, prefix))) {
        response.headers.set('Referrer-Policy', 'no-referrer');
      }
      refreshEnvCookie(req, response, publicCookie);
      return response;
    };
    // Hooks are order-dependent: each may short-circuit the ones after it.
    const runFrom = async (index: number): Promise<NextResponse> => {
      const hook = hooks.at(index);
      if (hook === undefined) {
        return finish(NextResponse.next({ request: { headers: requestHeaders() } }));
      }
      const result = await hook(req);
      return result.activated ? finish(result.response) : runFrom(index + 1);
    };
    const file = wellKnown.get(req.nextUrl.pathname);
    if (file !== undefined) {
      return finish(new NextResponse(file, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
    const signup = gate === undefined ? undefined : signupDecision(req.nextUrl, authPath, gate);
    if (signup?.kind === 'redirect') {
      return finish(NextResponse.redirect(signup.url));
    }
    if (signup?.kind === 'notFound') {
      return finish(NextResponse.rewrite(new URL(NOT_FOUND_ROUTE, req.url), { request: { headers: requestHeaders() } }));
    }
    return runFrom(0);
  };
}
