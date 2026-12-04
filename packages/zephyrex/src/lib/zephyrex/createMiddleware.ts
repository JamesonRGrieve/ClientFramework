// SPDX-License-Identifier: AGPL-3.0-or-later
import { createAuthMiddleware } from '@zephyrex/auth/auth.middleware';
import { NextResponse, type NextRequest } from 'next/server.js';
import { accountsEnabled, DEFAULT_AUTH_PATH } from './authPath';
import { contentSecurityPolicy, type CspFeatures, mintNonce, upgradesInsecure } from './contentSecurityPolicy';
import { PUBLIC_ENV_COOKIE, publicEnvCookieValue, runtimePublicEnv } from './publicEnv';
import { sessionOnlyAuthPaths } from './pages/user/authPagesConfig';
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
    privateRoutes: [...(config.auth?.privateRoutes ?? []), ...sessionOnlyAuthPaths(config)],
    landingOnly: config.auth?.landingOnly ?? false,
  });

/** The API paths a same-origin app serves, under its relative `baseUrl` ('' or '/api'). */
const API_PATHS = ['/v1/', '/graphql'];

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
 * The third-party features the policy lets in, from the config: reCAPTCHA once a site key is set,
 * Gravatar unless the app turns it off, and markdown's remote media unless the app turns it off.
 * An app without accounts shows neither sign-in pages nor a user's picture.
 */
function cspFeaturesFor(
  config: Pick<ZephyrexConfig, 'auth'> & { app?: Pick<ZephyrexConfig['app'], 'gravatar' | 'remoteMedia'> },
): CspFeatures {
  const accounts = accountsEnabled(config);
  return {
    recaptcha: accounts && (config.auth?.recaptchaSiteKey ?? '') !== '',
    gravatar: accounts && config.app?.gravatar !== false,
    remoteMedia: config.app?.remoteMedia !== false,
  };
}

/** The app settings behind the files the middleware answers itself. */
type WellKnownKeys = 'securityContact' | 'securityPolicyUrl' | 'robotsTxt' | 'sitemap';

/**
 * The plain-text files the middleware answers itself, by path: security.txt when the app names a
 * contact, robots.txt when it opts in. Built once, when the server starts.
 */
function wellKnownFiles(
  {
    app,
    auth,
  }: { app?: Pick<ZephyrexConfig['app'], WellKnownKeys>; auth?: Pick<NonNullable<ZephyrexConfig['auth']>, 'privateRoutes'> },
  /** Unset in a build without NEXT_PUBLIC_APP_URI (tests), whatever its type says. */
  appUri: string | undefined,
): Map<string, string> {
  const origin = (appUri ?? '').replace(/\/$/, '');
  const files = new Map<string, string>();
  const contact = app?.securityContact ?? '';
  if (contact !== '') {
    files.set(SECURITY_TXT_PATH, securityTxt({ contact, policy: app?.securityPolicyUrl, origin, now: new Date() }));
  }
  if (app?.robotsTxt === true) {
    const sitemap = app.sitemap === true && origin !== '' ? `${origin}/sitemap.xml` : undefined;
    files.set(ROBOTS_TXT_PATH, robotsTxt({ privateRoutes: auth?.privateRoutes, sitemap }));
  }
  return files;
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
  config: Pick<ZephyrexConfig, 'server' | 'auth' | 'extensions' | 'contentSecurityPolicy' | 'runtimeEnv'> & {
    app?: Pick<ZephyrexConfig['app'], 'gravatar' | 'remoteMedia' | WellKnownKeys>;
  },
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

  const development = process.env.NODE_ENV !== 'production';
  // The instance's public values, from runtime env when the server starts (see publicEnv), so one
  // build serves prod and dev; the build's own APP_URI is the fallback.
  const publicValues = runtimePublicEnv(config.runtimeEnv);
  const publicCookie = publicEnvCookieValue(publicValues);
  const upgradeInsecure = upgradesInsecure(development, publicValues['APP_URI'] ?? process.env.NEXT_PUBLIC_APP_URI);
  const proxyTo = apiProxyFor(config);
  const cspFeatures = cspFeaturesFor(config);
  const pageHeaders = securityHeaders(config.server.securityHeaders, { production: !development });
  // The files every site is asked for, fixed when the server starts (security.txt's Expires with it).
  const wellKnown = wellKnownFiles(config, publicValues['APP_URI'] ?? process.env.NEXT_PUBLIC_APP_URI);
  const cspAdditions = [
    ...(config.extensions ?? []).flatMap((ext) =>
      ext.contentSecurityPolicy === undefined ? [] : [ext.contentSecurityPolicy],
    ),
    ...(config.contentSecurityPolicy === undefined ? [] : [config.contentSecurityPolicy]),
  ];

  return async function middleware(req: NextRequest): Promise<NextResponse> {
    const nonce = mintNonce();
    const policy = contentSecurityPolicy({
      nonce,
      development,
      upgradeInsecure,
      features: cspFeatures,
      additions: cspAdditions,
    });
    const finish = (response: NextResponse): NextResponse => {
      response.headers.set(CSP_HEADER, policy);
      for (const [name, value] of pageHeaders) {
        response.headers.set(name, value);
      }
      // The browser's copy of the instance's public values, refreshed when they change.
      if (req.cookies.get(PUBLIC_ENV_COOKIE)?.value !== publicCookie) {
        response.cookies.set(PUBLIC_ENV_COOKIE, publicCookie, {
          path: '/',
          sameSite: 'lax',
          secure: req.nextUrl.protocol === 'https:',
        });
      }
      return response;
    };
    // The request headers a continuing (or rewritten) request carries, so Next stamps the nonce.
    const requestHeaders = (): Headers => {
      const headers = new Headers(req.headers);
      headers.set(NONCE_HEADER, nonce);
      headers.set(CSP_HEADER, policy);
      headers.set(PATHNAME_HEADER, req.nextUrl.pathname);
      return headers;
    };
    const continueRequest = (): NextResponse => NextResponse.next({ request: { headers: requestHeaders() } });
    // Hooks are order-dependent: each may short-circuit the ones after it.
    const runFrom = async (index: number): Promise<NextResponse> => {
      const hook = hooks.at(index);
      if (hook === undefined) {
        return finish(continueRequest());
      }
      const result = await hook(req);
      return result.activated ? finish(result.response) : runFrom(index + 1);
    };
    // The API answers for itself: proxied before the page's headers, gates and hooks.
    const upstream = proxyTo?.(req.nextUrl);
    if (upstream !== undefined) {
      return NextResponse.rewrite(upstream);
    }
    const file = wellKnown.get(req.nextUrl.pathname);
    if (file !== undefined) {
      return finish(new NextResponse(file, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
    const signup = gate === undefined ? undefined : signupDecision(new URL(req.url), authPath, gate);
    if (signup?.kind === 'redirect') {
      return finish(NextResponse.redirect(signup.url));
    }
    if (signup?.kind === 'notFound') {
      return finish(NextResponse.rewrite(new URL(NOT_FOUND_ROUTE, req.url), { request: { headers: requestHeaders() } }));
    }
    return runFrom(0);
  };
}
