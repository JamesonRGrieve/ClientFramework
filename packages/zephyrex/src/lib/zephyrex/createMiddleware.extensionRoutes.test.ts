// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * An extension's own private routes: a page an extension mounts (an OAuth consent page, say) needs a
 * session without each app having to list it, and a signed-out visit comes back to the same path and
 * query after sign-in, through the cookie the auth middleware sets and the browser reads.
 */
import { signedInDestination } from '@zephyrex/auth/lib/afterSignIn';
import { NextRequest } from 'next/server.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMiddleware } from './createMiddleware';
import type { ZephyrexClientExtension, ZephyrexConfig } from './types';

const ORIGIN = 'https://app.example.com';

const OAUTH_PROVIDER: ZephyrexClientExtension = { name: 'oauth-provider', privateRoutes: ['/oauth'] };
/** The consent page an OAuth client sends a signed-out browser to. */
const CONSENT = '/oauth/consent?request_id=r1';

const configWith = (
  extensions: ZephyrexClientExtension[],
  auth: ZephyrexConfig['auth'] = { privateRoutes: ['/team'] },
): Pick<ZephyrexConfig, 'server' | 'auth' | 'extensions' | 'security'> => ({
  server: { baseUrl: '/api', upstreamUrl: 'http://server:1996' },
  auth,
  extensions,
  security: { robotsTxt: true },
});

/** A signed-out browser opening `path` itself: a document navigation, so its return is remembered. */
const visit = (path: string): NextRequest =>
  new NextRequest(`${ORIGIN}${path}`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });

/** The `href=<value>` pair from the response's Set-Cookie headers, as the browser would keep it. */
const returnCookie = (response: Response): string | undefined =>
  response.headers
    .getSetCookie()
    .map((header) => header.split(';')[0] ?? '')
    .find((pair) => pair.startsWith('href='));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("an extension's private routes", () => {
  it('send a signed-out consent visit to sign in, remembering the full path and query', async () => {
    const response = await createMiddleware(configWith([OAUTH_PROVIDER]))(visit(CONSENT));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${ORIGIN}/user`);
    expect(response.cookies.get('href')?.value).toBe(CONSENT);
  });

  it("come back after sign-in with every & and = in the query, through Set-Cookie and the browser's read", async () => {
    const path =
      '/oauth/consent?request_id=r1&scope=openid%20email&state=a=b' +
      '&redirect_uri=https%3A%2F%2Fclient.example%2Fcb%3Fx%3D1%26y%3D2';
    const response = await createMiddleware(configWith([OAUTH_PROVIDER]))(visit(path));

    const pair = returnCookie(response);
    expect(pair).toBeDefined();
    // Serialized for the header: the query's own separators can't end the cookie or split it.
    expect(pair?.slice('href='.length)).not.toMatch(/[&=;\s]/);
    // Coming back after sign-in also tells the shell the session changed (auth's notifySessionChanged).
    vi.stubGlobal('window', { dispatchEvent: () => true });
    vi.stubGlobal('document', { cookie: pair });
    expect(signedInDestination({ authPath: '/user', manage: { path: '/manage' } })).toBe(path);
  });

  it("keep the app's own private routes alongside, so an app adds routes but can't unlist one", async () => {
    const middleware = createMiddleware(configWith([OAUTH_PROVIDER], { privateRoutes: ['/team'] }));

    const team = await middleware(visit('/team/1'));
    const consent = await middleware(visit(CONSENT));

    expect(team.headers.get('location')).toBe(`${ORIGIN}/user`);
    expect(consent.headers.get('location')).toBe(`${ORIGIN}/user`);
  });

  it('guard whole path segments: /book and /book/x, never /bookmarks or /storefront', async () => {
    const shop: ZephyrexClientExtension = { name: 'shop', privateRoutes: ['/book', '/store/'] };
    const middleware = createMiddleware(configWith([shop]));

    const where = async (path: string): Promise<[string, string | null]> => [
      path,
      (await middleware(visit(path))).headers.get('location'),
    ];
    const answers = await Promise.all(['/book', '/book/x', '/store', '/store/cart', '/bookmarks', '/storefront'].map(where));

    expect(answers).toEqual([
      ['/book', `${ORIGIN}/user`],
      ['/book/x', `${ORIGIN}/user`],
      ['/store', `${ORIGIN}/user`],
      ['/store/cart', `${ORIGIN}/user`],
      ['/bookmarks', null],
      ['/storefront', null],
    ]);
  });

  it('are Disallowed in robots.txt like the app’s own', async () => {
    const robots = await createMiddleware(configWith([OAUTH_PROVIDER]))(visit('/robots.txt'));

    const text = await robots.text();
    expect(text).toContain('Disallow: /team$\nDisallow: /team/\nDisallow: /oauth$\nDisallow: /oauth/\n');
  });

  it('add nothing when the extension is not registered', async () => {
    const response = await createMiddleware(configWith([]))(visit(CONSENT));

    expect(response.headers.get('location')).toBeNull();
    expect(response.cookies.get('href')).toBeUndefined();
  });

  it('add nothing in an app without accounts', async () => {
    const config = configWith([OAUTH_PROVIDER], { enabled: false });
    const response = await createMiddleware(config)(visit(CONSENT));

    expect(response.headers.get('location')).toBeNull();
    expect(response.cookies.get('href')).toBeUndefined();
  });

  it('are refused at start unless each is a path, naming the extension', () => {
    const bad: ZephyrexClientExtension = { name: 'oauth-provider', privateRoutes: ['oauth'] };

    expect(() => createMiddleware(configWith([bad]))).toThrow(
      `extension 'oauth-provider' privateRoutes entry "oauth" must be a path starting with '/'`,
    );
  });
});
