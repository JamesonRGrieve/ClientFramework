// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest, NextResponse } from 'next/server.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiBaseFor, apiProxyFor, createMiddleware, upstreamFor } from './createMiddleware';
import { PUBLIC_ENV_COOKIE, PUBLIC_ENV_HOST_COOKIE } from './publicEnv';
import type { MiddlewareHook } from './types';

const ORIGIN = 'https://app.example.com';
const HTTP_OK = 200;
const API_ORIGIN = 'https://api.example.com';
/** The header Next sets on a response that lets the request continue. */
const CONTINUES = 'x-middleware-next';
const UPSTREAM_REQUIRED = 'upstreamUrl is required';
const UPSTREAM = 'http://server:1996';
/** The header Next sets on a continuing request to carry this response's nonce. */
const SENT_NONCE = 'x-middleware-request-x-nonce';
const CSP = 'content-security-policy';
const PATHNAME = 'x-next-pathname';
const REWRITE = 'x-middleware-rewrite';
const ANALYTICS = 'https://analytics.example.org';
const ROBOTS = '/robots.txt';
const REGISTER = '/user/register';
const PROD_ORIGIN = 'https://rpg.example.com';
/** The framework's Referrer-Policy on every page an extension doesn't name. */
const USUAL_REFERRER = 'strict-origin-when-cross-origin';

const request = (path = '/team/1', session?: string): NextRequest => {
  const req = new NextRequest(`${ORIGIN}${path}`);
  if (session !== undefined) {
    req.cookies.set('zx_session', session);
  }
  return req;
};

const recording =
  (log: string[], name: string, activated = false): MiddlewareHook =>
  async () => {
    log.push(name);
    return Promise.resolve({ activated, response: NextResponse.redirect(`${ORIGIN}/elsewhere`) });
  };

const CONFIG = { server: { baseUrl: '/api' } };

describe('createMiddleware', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('runs built-in, app, then extension hooks in order and continues when none activates', async () => {
    const log: string[] = [];
    const middleware = createMiddleware(
      { ...CONFIG, extensions: [{ name: 'ext', middleware: [recording(log, 'extension')] }] },
      { builtinHooks: [recording(log, 'builtin')], hooks: [recording(log, 'app')] },
    );
    const response = await middleware(request());
    expect(log).toEqual(['builtin', 'app', 'extension']);
    expect(response.headers.get(CONTINUES)).toBe('1');
    // The page's path goes to the app on the request, never to the browser.
    expect(response.headers.get('x-middleware-request-x-next-pathname')).toBe('/team/1');
    expect(response.headers.get(PATHNAME)).toBeNull();
  });

  it('answers with the first activating hook and skips the rest', async () => {
    const log: string[] = [];
    const middleware = createMiddleware(
      { ...CONFIG, extensions: [{ name: 'ext', middleware: [recording(log, 'never')] }] },
      { builtinHooks: [], hooks: [recording(log, 'first', true)] },
    );
    const response = await middleware(request());
    expect(log).toEqual(['first']);
    expect(response.headers.get('location')).toBe(`${ORIGIN}/elsewhere`);
    expect(response.headers.get(PATHNAME)).toBeNull();
  });

  it('sends the security headers on every page, with the app’s permissions and HSTS choice', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const app = createMiddleware(
      { ...CONFIG, security: { headers: { permissions: { microphone: '(self)' } } } },
      { builtinHooks: [] },
    );
    const response = await app(request());
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Referrer-Policy')).toBe(USUAL_REFERRER);
    expect(response.headers.get('Permissions-Policy')).toContain('microphone=(self)');
    expect(response.headers.get('Strict-Transport-Security')).toContain('max-age=');
    const lan = createMiddleware({ ...CONFIG, security: { headers: { hsts: false } } }, { builtinHooks: [] });
    expect((await lan(request())).headers.get('Strict-Transport-Security')).toBeNull();
  });

  it('sends no referrer at all from the pages an extension names, and the usual one elsewhere', async () => {
    const app = createMiddleware(
      { ...CONFIG, extensions: [{ name: 'ext', noReferrerRoutes: ['/shared'] }] },
      { builtinHooks: [] },
    );
    const policy = async (path: string): Promise<string | null> => (await app(request(path))).headers.get('Referrer-Policy');
    expect(await policy('/shared')).toBe('no-referrer');
    expect(await policy('/shared/conversation')).toBe('no-referrer');
    // A prefix names its own pages, not every path that happens to start with the same letters.
    expect(await policy('/shared-files')).toBe(USUAL_REFERRER);
    expect(await policy('/team/1')).toBe(USUAL_REFERRER);
  });

  it('answers security.txt from the app’s contact, and robots.txt only when the app asks for it', async () => {
    const app = createMiddleware(
      {
        ...CONFIG,
        app: { securityContact: 'security@example.com', robotsTxt: true },
        auth: { privateRoutes: ['/team'] },
      },
      { builtinHooks: [recording([], 'guard', true)] },
    );
    const security = await app(request('/.well-known/security.txt'));
    expect(security.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await security.text()).toContain('Contact: mailto:security@example.com\n');
    expect(await (await app(request(ROBOTS))).text()).toContain('Disallow: /team$\nDisallow: /team/\n');

    // The app's own app/robots.ts answers unless it opts in: the middleware would hide it.
    const own = createMiddleware(CONFIG, { builtinHooks: [] });
    expect((await own(request('/.well-known/security.txt'))).headers.get(CONTINUES)).toBe('1');
    expect((await own(request(ROBOTS))).headers.get(CONTINUES)).toBe('1');
  });

  it('lets a throwing hook fail the request instead of silently skipping auth', async () => {
    const failing: MiddlewareHook = async () => Promise.reject(new Error('boom'));
    const middleware = createMiddleware(CONFIG, { builtinHooks: [failing] });
    await expect(middleware(request())).rejects.toThrow('boom');
  });

  it('sends a fresh-nonce CSP on every response, and hands the nonce on with a continuing request', async () => {
    const middleware = createMiddleware(CONFIG, { builtinHooks: [] });
    const first = await middleware(request());
    const policy = first.headers.get(CSP) ?? '';
    const nonce = first.headers.get(SENT_NONCE) ?? '';
    expect(nonce).not.toBe('');
    expect(policy).toContain(`'nonce-${nonce}'`);
    // Next reads the policy from the request to stamp the nonce on its own scripts.
    expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
    const second = await middleware(request());
    expect(second.headers.get(SENT_NONCE)).not.toBe(nonce);
  });

  it('puts the CSP on a hook’s own answer too, and adds the app’s sources', async () => {
    const middleware = createMiddleware(
      { ...CONFIG, contentSecurityPolicy: { 'connect-src': [ANALYTICS] } },
      { builtinHooks: [recording([], 'redirect', true)] },
    );
    const response = await middleware(request());
    expect(response.headers.get('location')).toBe(`${ORIGIN}/elsewhere`);
    expect(response.headers.get(CSP)).toContain(ANALYTICS);
  });

  it('lets in only the third parties the config turns on, and the extensions’ own sources', async () => {
    const policyFor = async (config: Parameters<typeof createMiddleware>[0]): Promise<string> => {
      const response = await createMiddleware(config, { builtinHooks: [] })(request());
      return response.headers.get(CSP) ?? '';
    };
    const defaults = await policyFor(CONFIG);
    expect(defaults).toContain('https://www.gravatar.com');
    expect(defaults).toContain('https://www.youtube.com');
    expect(defaults).not.toContain('https://www.google.com');
    expect(defaults).not.toContain('https://js.stripe.com');

    expect(await policyFor({ ...CONFIG, auth: { recaptchaSiteKey: 'site' } })).toContain('https://www.gstatic.com');

    const lite = await policyFor({
      ...CONFIG,
      auth: { enabled: false, recaptchaSiteKey: 'site' },
      app: { remoteMedia: false },
    });
    expect(lite).not.toMatch(/https:/);
    expect(lite).toContain("frame-src 'none'");

    const paid = await policyFor({
      ...CONFIG,
      extensions: [{ name: 'payment', contentSecurityPolicy: { 'frame-src': ['https://js.stripe.com'] } }],
    });
    expect(paid).toContain('frame-src https://www.youtube.com https://js.stripe.com');
  });

  it('refuses at start an extension’s source that would add a directive, rather than serve it', () => {
    const injecting = {
      name: 'bad',
      contentSecurityPolicy: { 'img-src': ["https://cdn.example.org; script-src 'unsafe-inline'"] },
    };
    expect(() => createMiddleware({ ...CONFIG, extensions: [injecting] }, { builtinHooks: [] })).toThrow(
      `img-src source "https://cdn.example.org; script-src 'unsafe-inline'" from extension 'bad' is not a single source`,
    );
    expect(() =>
      createMiddleware({ ...CONFIG, contentSecurityPolicy: { 'connect-src': ['a b'] } }, { builtinHooks: [] }),
    ).toThrow(`from the app's config`);
  });

  it('takes its security settings from config.security, and refuses one set twice', async () => {
    const middleware = createMiddleware(
      {
        ...CONFIG,
        security: {
          csp: { 'connect-src': [ANALYTICS] },
          headers: { permissions: { microphone: '(self)' } },
          robotsTxt: true,
        },
      },
      { builtinHooks: [] },
    );
    const page = await middleware(request());
    expect(page.headers.get(CSP)).toContain(ANALYTICS);
    expect(page.headers.get('permissions-policy')).toContain('microphone=(self)');
    expect((await middleware(request(ROBOTS))).headers.get('content-type')).toContain('text/plain');
    expect(() =>
      createMiddleware({ ...CONFIG, app: { robotsTxt: true }, security: { robotsTxt: true } }, { builtinHooks: [] }),
    ).toThrow('sets both');
  });

  it('builds the policy once, and only the nonce differs between responses', async () => {
    const middleware = createMiddleware(CONFIG, { builtinHooks: [] });
    const [first, second] = await Promise.all([middleware(request()), middleware(request())]);
    const nonceOf = (policy: string | null): string => /'nonce-([^']+)'/.exec(policy ?? '')?.[1] ?? '';
    const firstPolicy = first.headers.get(CSP) ?? '';
    expect(nonceOf(firstPolicy)).not.toBe(nonceOf(second.headers.get(CSP)));
    expect(second.headers.get(CSP)).toBe(firstPolicy.replace(nonceOf(firstPolicy), nonceOf(second.headers.get(CSP))));
  });

  it('guards nothing, and needs no API, for an app without accounts', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    // No upstreamUrl: an app without accounts may have no API for a session check to reach.
    const middleware = createMiddleware({ server: { baseUrl: '' }, auth: { enabled: false, privateRoutes: ['/team'] } });
    const response = await middleware(request('/team/1', 'sess-1'));
    expect(response.headers.get(CONTINUES)).toBe('1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('guards the configured private routes by default', async () => {
    const middleware = createMiddleware({
      server: { baseUrl: '/api', upstreamUrl: UPSTREAM },
      auth: { privateRoutes: ['/team'] },
    });
    const response = await middleware(request('/team/1'));
    expect(response.headers.get('location')).toBe(`${ORIGIN}/user`);
    expect((await middleware(request('/pricing'))).headers.get(CONTINUES)).toBe('1');
  });

  it('guards the extensions’ auth pages that need a session, and only those', async () => {
    const Page = (): null => null;
    const middleware = createMiddleware({
      server: { baseUrl: '/api', upstreamUrl: UPSTREAM },
      extensions: [
        {
          name: 'pairing',
          authPages: [
            { path: '/pair', component: Page },
            { path: '/pair/approve', component: Page, requiresSession: true },
          ],
        },
      ],
    });
    const approve = await middleware(request('/user/pair/approve?token=t1'));
    expect(approve.headers.get('location')).toBe(`${ORIGIN}/user`);
    expect((await middleware(request('/user/pair'))).headers.get(CONTINUES)).toBe('1');
  });

  it('turns the sign-up page away while sign-up is closed: not found, or to the app’s target', async () => {
    const log: string[] = [];
    const closedWith = (disabledPath?: string): ReturnType<typeof createMiddleware> =>
      createMiddleware(CONFIG, {
        builtinHooks: [recording(log, 'builtin')],
        signupGate: { mode: 'closed', disabledPath },
      });
    const notFound = await closedWith()(request(REGISTER));
    expect(notFound.headers.get(REWRITE)).toBe(`${ORIGIN}/_not-found`);
    // The not-found page still gets this response's nonce for its scripts.
    expect(notFound.headers.get(SENT_NONCE)).not.toBeNull();
    expect(notFound.headers.get(CSP)).not.toBeNull();
    const waitlist = await closedWith('/waitlist')(request(REGISTER));
    expect(waitlist.headers.get('location')).toBe(`${ORIGIN}/waitlist`);
    expect(log).toEqual([]);
    // Signing in is never turned away.
    expect((await closedWith('/waitlist')(request('/user/login'))).headers.get(CONTINUES)).toBe('1');
    expect(log).toEqual(['builtin']);
  });

  it('leaves the sign-up page alone while sign-up is open, and in an app without accounts', async () => {
    const open = createMiddleware(CONFIG, { builtinHooks: [], signupGate: { mode: 'open', disabledPath: '/waitlist' } });
    expect((await open(request(REGISTER))).headers.get(CONTINUES)).toBe('1');
    const noAccounts = createMiddleware(
      { server: { baseUrl: '' }, auth: { enabled: false } },
      { signupGate: { mode: 'closed', disabledPath: '/waitlist' } },
    );
    expect((await noAccounts(request(REGISTER))).headers.get(CONTINUES)).toBe('1');
  });

  it('checks a session against the upstream API', async () => {
    const fetchMock = vi.fn(async () => Promise.resolve(new Response(null, { status: HTTP_OK })));
    vi.stubGlobal('fetch', fetchMock);
    const middleware = createMiddleware({
      server: { baseUrl: '/api', upstreamUrl: 'http://server:1996/' },
      auth: { privateRoutes: ['/team'], authPath: '/account' },
    });
    const response = await middleware(request('/team/1', 'sess-1'));
    expect(response.headers.get(CONTINUES)).toBe('1');
    expect(fetchMock).toHaveBeenCalledWith('http://server:1996/v1/user', expect.anything());
  });
});

describe('createMiddleware, one build for every instance', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const NO_HOOKS = { builtinHooks: [] };
  const served = async (appUri: string): Promise<Record<string, string>> => {
    vi.stubEnv('APP_URI', appUri);
    const response = await createMiddleware(CONFIG, NO_HOOKS)(request());
    return JSON.parse(response.cookies.get(PUBLIC_ENV_HOST_COOKIE)?.value ?? '{}') as Record<string, string>;
  };

  it('serves each instance its own origin and cookie domain from runtime env alone', async () => {
    expect(await served(PROD_ORIGIN)).toEqual({
      APP_URI: PROD_ORIGIN,
      COOKIE_DOMAIN: 'example.com',
    });
    expect(await served('https://dev.rpg.test')).toEqual({ APP_URI: 'https://dev.rpg.test', COOKIE_DOMAIN: 'rpg.test' });
  });

  it('upgrades insecure requests by the instance’s own origin', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('APP_URI', 'http://127.0.0.1:1109');
    const plain = await createMiddleware(CONFIG, NO_HOOKS)(request());
    expect(plain.headers.get(CSP)).not.toContain('upgrade-insecure-requests');
    vi.stubEnv('APP_URI', PROD_ORIGIN);
    const secure = await createMiddleware(CONFIG, NO_HOOKS)(request());
    expect(secure.headers.get(CSP)).toContain('upgrade-insecure-requests');
  });

  it('sends the cookie again only when the browser’s copy is stale', async () => {
    vi.stubEnv('APP_URI', ORIGIN);
    const middleware = createMiddleware(CONFIG, NO_HOOKS);
    const first = await middleware(request());
    const value = first.cookies.get(PUBLIC_ENV_HOST_COOKIE)?.value ?? '';
    const again = request();
    again.cookies.set(PUBLIC_ENV_HOST_COOKIE, value);
    expect((await middleware(again)).cookies.get(PUBLIC_ENV_HOST_COOKIE)).toBeUndefined();
  });

  it('keeps the browser’s copy in a __Host- cookie over https, which no subdomain can set', async () => {
    const response = await createMiddleware(CONFIG, NO_HOOKS)(request());
    expect(response.cookies.get(PUBLIC_ENV_HOST_COOKIE)).toMatchObject({ path: '/', secure: true, sameSite: 'lax' });
    expect(response.cookies.get(PUBLIC_ENV_HOST_COOKIE)?.domain).toBeUndefined();
    expect(response.cookies.get(PUBLIC_ENV_COOKIE)).toBeUndefined();
  });

  it('keeps the plain name over http, where a __Host- cookie can’t be set', async () => {
    const response = await createMiddleware(CONFIG, NO_HOOKS)(new NextRequest('http://127.0.0.1:1109/team/1'));
    expect(response.cookies.get(PUBLIC_ENV_COOKIE)).toMatchObject({ path: '/', secure: false });
    expect(response.cookies.get(PUBLIC_ENV_HOST_COOKIE)).toBeUndefined();
  });

  it('clears the plain copy an earlier version set over https', async () => {
    const stale = request();
    stale.cookies.set(PUBLIC_ENV_COOKIE, '{"APP_URI":"https://evil.example"}');
    const response = await createMiddleware(CONFIG, NO_HOOKS)(stale);
    expect(response.cookies.get(PUBLIC_ENV_COOKIE)).toMatchObject({ value: '', path: '/', expires: new Date(0) });
  });

  it('refuses at start a private route that is not a path, which would guard nothing', () => {
    const server = { baseUrl: '', upstreamUrl: UPSTREAM };
    expect(() => createMiddleware({ server, auth: { privateRoutes: ['/notes', 'team'] } })).toThrow(
      `auth.privateRoutes entry "team" must be a path starting with '/'`,
    );
    expect(() => createMiddleware({ server, auth: { privateRoutes: ['/notes', '/team/'] } })).not.toThrow();
  });

  it('refuses an app’s runtime name that reads as a secret', () => {
    expect(() => createMiddleware({ ...CONFIG, runtimeEnv: ['STRIPE_SECRET'] }, NO_HOOKS)).toThrow('looks like a secret');
  });

  it('proxies the API to the upstream it was started with', async () => {
    const middleware = createMiddleware({ server: { baseUrl: '', upstreamUrl: UPSTREAM } }, NO_HOOKS);
    const response = await middleware(request('/v1/user?x=1'));
    expect(response.headers.get(REWRITE)).toBe(`${UPSTREAM}/v1/user?x=1`);
    expect(response.cookies.get(PUBLIC_ENV_COOKIE)).toBeUndefined();
    expect(response.cookies.get(PUBLIC_ENV_HOST_COOKIE)).toBeUndefined();
  });
});

describe('createMiddleware, request headers only it may set', () => {
  const FORGED_NONCE = 'forged-nonce';
  const FORGED_PATH = '/forged';
  const OWN = ['x-nonce', PATHNAME, CSP];
  const OVERRIDE = 'x-middleware-override-headers';
  const NO_HOOKS = { builtinHooks: [] };
  const sent = (response: NextResponse, name: string): string | null => response.headers.get(`x-middleware-request-${name}`);

  const forged = (path = '/team/1'): NextRequest => {
    const req = request(path);
    req.headers.set('x-nonce', FORGED_NONCE);
    req.headers.set(PATHNAME, FORGED_PATH);
    req.headers.set(CSP, `script-src 'nonce-${FORGED_NONCE}'`);
    req.headers.set('accept-language', 'en');
    return req;
  };

  /** The nonce the response's own policy names. */
  const policyNonce = (response: NextResponse): string => /'nonce-([^']+)'/.exec(response.headers.get(CSP) ?? '')?.[1] ?? '';

  /** The middleware's own values reach the app, and the client's are gone. */
  const expectOwn = (response: NextResponse, path: string): void => {
    expect(sent(response, 'x-nonce')).toBe(policyNonce(response));
    expect(sent(response, PATHNAME)).toBe(path);
    expect(sent(response, CSP)).toBe(response.headers.get(CSP));
    expect(response.headers.get(OVERRIDE)?.split(',')).toEqual(expect.arrayContaining(OWN));
    expect(JSON.stringify([...response.headers])).not.toContain(FORGED_NONCE);
  };

  it('hides the client’s values from every hook', async () => {
    const seen: (string | null)[] = [];
    const looking: MiddlewareHook = async (req) => {
      seen.push(...OWN.map((name) => req.headers.get(name)));
      return Promise.resolve({ activated: false, response: NextResponse.next() });
    };
    await createMiddleware(CONFIG, { builtinHooks: [looking] })(forged());
    expect(seen).toEqual([null, null, null]);
  });

  it('replaces them when no hook answers', async () => {
    const response = await createMiddleware(CONFIG, NO_HOOKS)(forged());
    expect(response.headers.get(CONTINUES)).toBe('1');
    expectOwn(response, '/team/1');
  });

  it('replaces them when a hook answers with a bare next(), keeping the rest of the request', async () => {
    const passing: MiddlewareHook = async () => Promise.resolve({ activated: true, response: NextResponse.next() });
    const response = await createMiddleware(CONFIG, { builtinHooks: [passing] })(forged());
    expectOwn(response, '/team/1');
    expect(sent(response, 'accept-language')).toBe('en');
  });

  it('replaces them when a hook sets request headers of its own, and keeps the hook’s others', async () => {
    const headers = new Headers({ 'x-nonce': FORGED_NONCE, [PATHNAME]: FORGED_PATH, 'x-tenant': 'acme' });
    const overriding: MiddlewareHook = async () =>
      Promise.resolve({ activated: true, response: NextResponse.next({ request: { headers } }) });
    const response = await createMiddleware(CONFIG, { builtinHooks: [overriding] })(forged());
    expectOwn(response, '/team/1');
    expect(sent(response, 'x-tenant')).toBe('acme');
  });

  it('replaces them on a hook’s rewrite, and leaves a redirect’s alone', async () => {
    const rewriting: MiddlewareHook = async (req) =>
      Promise.resolve({ activated: true, response: NextResponse.rewrite(new URL('/elsewhere', req.url)) });
    expectOwn(await createMiddleware(CONFIG, { builtinHooks: [rewriting] })(forged()), '/team/1');
    const redirecting = await createMiddleware(CONFIG, { builtinHooks: [recording([], 'r', true)] })(forged());
    expect(redirecting.headers.get(OVERRIDE)).toBeNull();
  });

  it('drops them from a proxied API request', async () => {
    const middleware = createMiddleware({ server: { baseUrl: '', upstreamUrl: UPSTREAM } }, NO_HOOKS);
    const response = await middleware(forged('/v1/user'));
    expect(response.headers.get(REWRITE)).toBe(`${UPSTREAM}/v1/user`);
    expect(response.headers.get(OVERRIDE)?.split(',')).not.toContain('x-nonce');
    expect(JSON.stringify([...response.headers])).not.toContain(FORGED_NONCE);
    expect(response.headers.get(CSP)).toBeNull();
  });
});

describe('apiProxyFor', () => {
  const at = (path: string): URL => new URL(`${ORIGIN}${path}`);

  it('sends the API paths under a relative base to the upstream, and nothing else', () => {
    const root = apiProxyFor({ server: { baseUrl: '', upstreamUrl: `${UPSTREAM}/` } });
    expect(root?.(at('/graphql'))?.href).toBe(`${UPSTREAM}/graphql`);
    expect(root?.(at('/v1/team/1'))?.href).toBe(`${UPSTREAM}/v1/team/1`);
    expect(root?.(at('/team/1'))).toBeUndefined();
    expect(root?.(at('/graphql-docs'))).toBeUndefined();
    const api = apiProxyFor({ server: { baseUrl: '/api', upstreamUrl: UPSTREAM } });
    expect(api?.(at('/api/v1/user'))?.href).toBe(`${UPSTREAM}/v1/user`);
    expect(api?.(at('/v1/user'))).toBeUndefined();
  });

  it('proxies nothing for an absolute base, with no upstream, or when the app opts out', () => {
    vi.stubEnv('API_URI', '');
    expect(apiProxyFor({ server: { baseUrl: API_ORIGIN, upstreamUrl: UPSTREAM } })).toBeUndefined();
    expect(apiProxyFor({ server: { baseUrl: '' } })).toBeUndefined();
    // A lite edition answers /api/v1 itself, with its own origin as the upstream: no proxy loop.
    expect(
      apiProxyFor({ server: { baseUrl: '/api', upstreamUrl: 'http://127.0.0.1:1109/api', proxyApi: false } }),
    ).toBeUndefined();
  });
});

describe('upstreamFor', () => {
  const FALLBACK = 'http://127.0.0.1:1996';
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('takes the configured upstream first, then API_URI at runtime, then the fallback', () => {
    vi.stubEnv('API_URI', 'http://api.internal:2001/');
    expect(upstreamFor({ server: { baseUrl: '', upstreamUrl: UPSTREAM, fallbackUpstreamUrl: FALLBACK } })).toBe(UPSTREAM);
    expect(upstreamFor({ server: { baseUrl: '', fallbackUpstreamUrl: FALLBACK } })).toBe('http://api.internal:2001');
    vi.stubEnv('API_URI', '');
    expect(upstreamFor({ server: { baseUrl: '', fallbackUpstreamUrl: FALLBACK } })).toBe(FALLBACK);
    expect(upstreamFor({ server: { baseUrl: '' } })).toBe('');
  });

  it('lets the runtime API_URI serve the proxy and the session check with no upstream in code', () => {
    vi.stubEnv('API_URI', UPSTREAM);
    expect(apiBaseFor({ server: { baseUrl: '' } })).toBe(UPSTREAM);
    expect(apiProxyFor({ server: { baseUrl: '' } })?.(new URL(`${ORIGIN}/v1/user`))?.href).toBe(`${UPSTREAM}/v1/user`);
  });
});

describe('apiBaseFor', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is the upstream, else an absolute base', () => {
    expect(apiBaseFor({ server: { baseUrl: '/api', upstreamUrl: 'http://server:1996/' } })).toBe('http://server:1996');
    expect(apiBaseFor({ server: { baseUrl: 'https://api.example.com/' } })).toBe(API_ORIGIN);
  });

  it('takes an empty upstream as none', () => {
    vi.stubEnv('API_URI', '');
    expect(apiBaseFor({ server: { baseUrl: API_ORIGIN, upstreamUrl: '' } })).toBe(API_ORIGIN);
    expect(() => apiBaseFor({ server: { baseUrl: '/api', upstreamUrl: ' ' } })).toThrow(UPSTREAM_REQUIRED);
  });

  it('refuses a same-origin base with no upstream rather than trust the request’s host', () => {
    vi.stubEnv('API_URI', '');
    expect(() => apiBaseFor({ server: { baseUrl: '/api' } })).toThrow(UPSTREAM_REQUIRED);
    expect(() => apiBaseFor({ server: { baseUrl: '' } })).toThrow(UPSTREAM_REQUIRED);
    expect(() => createMiddleware({ server: { baseUrl: '' } })).toThrow(UPSTREAM_REQUIRED);
  });
});
