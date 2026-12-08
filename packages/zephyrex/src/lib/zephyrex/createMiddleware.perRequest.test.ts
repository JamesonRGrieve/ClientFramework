// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The middleware works out everything a config decides once, when it is built, and never per request.
 *
 * Measured on main 2ccf746 (2026-12-08): with the policy, headers, well-known files and sign-up gate
 * built at createMiddleware, a public page costs one nonce, one header copy and a cookie check. This
 * pins that shape rather than a timing, so it holds on any machine: each per-config builder is
 * counted while the middleware is built, then must not run again across every kind of request.
 */
import { NextRequest, NextResponse } from 'next/server.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as AuthMiddleware from '@zephyrex/auth/auth.middleware';
import type * as Csp from './contentSecurityPolicy';
import { createMiddleware } from './createMiddleware';
import type * as AuthPages from './pages/user/authPagesConfig';
import type * as PublicEnv from './publicEnv';
import type * as SecurityConfig from './securityConfig';
import type * as SecurityHeaders from './securityHeaders';
import type * as SignupGate from './signupGate';
import type { MiddlewareHook } from './types';
import type * as WellKnown from './wellKnown';

const ORIGIN = 'https://app.example.com';

vi.mock('./contentSecurityPolicy', async (importOriginal) => {
  const actual = await importOriginal<typeof Csp>();
  return {
    ...actual,
    cspFor: vi.fn(actual.cspFor),
    checkCspSources: vi.fn(actual.checkCspSources),
    upgradesInsecure: vi.fn(actual.upgradesInsecure),
  };
});
vi.mock('./securityConfig', async (importOriginal) => {
  const actual = await importOriginal<typeof SecurityConfig>();
  return { ...actual, securityConfig: vi.fn(actual.securityConfig) };
});
vi.mock('./securityHeaders', async (importOriginal) => {
  const actual = await importOriginal<typeof SecurityHeaders>();
  return { ...actual, securityHeaders: vi.fn(actual.securityHeaders) };
});
vi.mock('./wellKnown', async (importOriginal) => {
  const actual = await importOriginal<typeof WellKnown>();
  return { ...actual, securityTxt: vi.fn(actual.securityTxt), robotsTxt: vi.fn(actual.robotsTxt) };
});
vi.mock('./signupGate', async (importOriginal) => {
  const actual = await importOriginal<typeof SignupGate>();
  return { ...actual, signupGateFromEnv: vi.fn(actual.signupGateFromEnv) };
});
vi.mock('./publicEnv', async (importOriginal) => {
  const actual = await importOriginal<typeof PublicEnv>();
  return {
    ...actual,
    runtimePublicEnv: vi.fn(actual.runtimePublicEnv),
    publicEnvCookieValue: vi.fn(actual.publicEnvCookieValue),
  };
});
vi.mock('./pages/user/authPagesConfig', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthPages>();
  return { ...actual, sessionOnlyAuthPaths: vi.fn(actual.sessionOnlyAuthPaths) };
});
vi.mock('@zephyrex/auth/auth.middleware', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthMiddleware>();
  return { ...actual, createAuthMiddleware: vi.fn(actual.createAuthMiddleware) };
});

const csp = await import('./contentSecurityPolicy');
const security = await import('./securityConfig');
const headers = await import('./securityHeaders');
const wellKnown = await import('./wellKnown');
const signup = await import('./signupGate');
const publicEnv = await import('./publicEnv');
const authPages = await import('./pages/user/authPagesConfig');
const auth = await import('@zephyrex/auth/auth.middleware');

/** Every builder a config's middleware runs once, by name. */
const BUILDERS = {
  cspFor: csp.cspFor,
  checkCspSources: csp.checkCspSources,
  upgradesInsecure: csp.upgradesInsecure,
  securityConfig: security.securityConfig,
  securityHeaders: headers.securityHeaders,
  securityTxt: wellKnown.securityTxt,
  robotsTxt: wellKnown.robotsTxt,
  signupGateFromEnv: signup.signupGateFromEnv,
  runtimePublicEnv: publicEnv.runtimePublicEnv,
  publicEnvCookieValue: publicEnv.publicEnvCookieValue,
  sessionOnlyAuthPaths: authPages.sessionOnlyAuthPaths,
  createAuthMiddleware: auth.createAuthMiddleware,
};

/** How many times each builder has run so far. */
function runs(): Record<string, number> {
  return Object.fromEntries(Object.entries(BUILDERS).map(([name, builder]) => [name, vi.mocked(builder).mock.calls.length]));
}

const passHook: MiddlewareHook = async () => Promise.resolve({ activated: false, response: NextResponse.next() });

/** A config that turns on every per-config part: a policy from the app and an extension, both files, hooks. */
const CONFIG = {
  server: { baseUrl: '/api', upstreamUrl: 'http://server:1996' },
  auth: { privateRoutes: ['/team', '/settings'], recaptchaSiteKey: 'site-key' },
  security: {
    csp: { 'connect-src': ['https://analytics.example.com'] },
    securityTxt: { contact: 'mailto:security@example.com' },
    robotsTxt: { sitemap: true },
  },
  extensions: [{ name: 'pay', middleware: [passHook], contentSecurityPolicy: { 'script-src': ['https://js.stripe.com'] } }],
};

const page = (path: string, cookies: Record<string, string> = {}): NextRequest => {
  const req = new NextRequest(`${ORIGIN}${path}`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });
  for (const [name, value] of Object.entries(cookies)) {
    req.cookies.set(name, value);
  }
  return req;
};

beforeAll(() => {
  vi.stubEnv('REGISTRATION_MODE', 'closed');
  vi.stubEnv('SIGNUP_DISABLED_PATH', '/waitlist');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.resolve(new Response('{}', { status: 200 }))),
  );
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the middleware builds its config once', () => {
  it('runs each per-config builder while it is built, and none of them per request', async () => {
    const before = runs();
    const middleware = createMiddleware(CONFIG);
    const built = runs();
    for (const name of Object.keys(BUILDERS)) {
      expect(built[name], `${name} runs while the middleware is built`).toBeGreaterThan(before[name] ?? 0);
    }

    const first = await middleware(page('/about'));
    const envCookie = first.cookies.get('__Host-zx_env')?.value ?? '';
    const answers = await Promise.all([
      middleware(page('/about', { '__Host-zx_env': envCookie })),
      middleware(page('/about', { zx_env: '{}' })),
      middleware(page('/team/1', { zx_session: 'abc' })),
      middleware(page('/api/v1/user')),
      middleware(page('/robots.txt')),
      middleware(page('/.well-known/security.txt')),
      middleware(page('/user/register')),
    ]);

    // The requests took the paths they name: a policy on pages, the files answered, sign-up sent away.
    expect(envCookie).not.toBe('');
    expect(first.headers.get('content-security-policy')).toContain('https://js.stripe.com');
    const [, , , api, robots, securityTxtFile, register] = answers;
    expect(api.headers.get('x-middleware-rewrite')).toBe('http://server:1996/v1/user');
    expect(await robots.text()).toContain('Disallow: /team');
    expect(await securityTxtFile.text()).toContain('Contact: mailto:security@example.com');
    expect(register.headers.get('location')).toBe(`${ORIGIN}/waitlist`);

    expect(runs()).toEqual(built);
  });
});
