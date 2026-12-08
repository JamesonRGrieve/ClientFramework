// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The server's liveness probe on the app's origin: `/healthz` goes to the server, exactly, while
 * `/health` and the pages under it stay the app's own (the health extension guards them), so a probe
 * of the app's `/health` would only ever see a page or a sign-in redirect. The readiness probe,
 * `/readyz`, is never proxied: its failure body names internal problems, so it is probed on the
 * server itself, from inside the network, and on the app's origin it is just an app route.
 */
import { NextRequest } from 'next/server.js';
import { describe, expect, it } from 'vitest';
import { apiProxyFor, createMiddleware } from './createMiddleware';
import type { ZephyrexClientExtension } from './types';

const ORIGIN = 'https://app.example.com';
const UPSTREAM = 'http://server:1996';
/** The header Next sets when the middleware rewrites a request to another URL. */
const REWRITE = 'x-middleware-rewrite';

const HEALTH: ZephyrexClientExtension = { name: 'health', privateRoutes: ['/health'] };

const visit = (path: string): NextRequest =>
  new NextRequest(`${ORIGIN}${path}`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });

describe("the server's health probes", () => {
  it('forward /healthz exactly, under either baseUrl, and never /readyz', () => {
    const root = apiProxyFor({ server: { baseUrl: '', upstreamUrl: UPSTREAM } });
    const api = apiProxyFor({ server: { baseUrl: '/api', upstreamUrl: UPSTREAM } });
    const at = (proxy: typeof root, path: string): string | undefined => proxy?.(new URL(`${ORIGIN}${path}`))?.href;

    expect(at(root, '/healthz?verbose=1')).toBe(`${UPSTREAM}/healthz?verbose=1`);
    expect(at(api, '/api/healthz')).toBe(`${UPSTREAM}/healthz`);
    const notProxied = ['/readyz', '/readyz?verbose=1', '/api/readyz', '/healthz/x', '/healthzz', '/health', '/health/x'];
    for (const path of [...notProxied, '/api/health']) {
      expect(at(root, path), path).toBeUndefined();
      expect(at(api, path), path).toBeUndefined();
    }
  });

  it("leave /readyz, /health and /health/x to the app, where the health extension's guard answers /health", async () => {
    const middleware = createMiddleware({
      server: { baseUrl: '', upstreamUrl: UPSTREAM },
      auth: { privateRoutes: [] },
      extensions: [HEALTH],
    });

    const [healthz, readyz, health, under] = await Promise.all([
      middleware(visit('/healthz')),
      middleware(visit('/readyz')),
      middleware(visit('/health')),
      middleware(visit('/health/sleep')),
    ]);

    expect(healthz.headers.get(REWRITE)).toBe(`${UPSTREAM}/healthz`);
    // An app route like any other: not rewritten to the server, not guarded, so the app answers it.
    expect(readyz.headers.get(REWRITE)).toBeNull();
    expect(readyz.headers.get('location')).toBeNull();
    expect(health.headers.get(REWRITE)).toBeNull();
    expect(health.headers.get('location')).toBe(`${ORIGIN}/user`);
    expect(under.headers.get('location')).toBe(`${ORIGIN}/user`);
  });
});
