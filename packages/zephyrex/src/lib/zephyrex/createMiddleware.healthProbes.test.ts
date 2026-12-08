// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The server's liveness and readiness probes on the app's origin: `/healthz` and `/readyz` go to the
 * server, exactly, while `/health` and the pages under it stay the app's own (the health extension
 * guards them), so a probe of the app's `/health` would only ever see a page or a sign-in redirect.
 */
import { NextRequest } from 'next/server.js';
import { describe, expect, it } from 'vitest';
import { apiProxyFor, createMiddleware } from './createMiddleware';
import type { ZephyrexClientExtension } from './types';

const ORIGIN = 'https://app.example.com';
const UPSTREAM = 'http://server:1996';

const HEALTH: ZephyrexClientExtension = { name: 'health', privateRoutes: ['/health'] };

const visit = (path: string): NextRequest =>
  new NextRequest(`${ORIGIN}${path}`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });

describe("the server's health probes", () => {
  it('forward /healthz and /readyz exactly, under either baseUrl', () => {
    const root = apiProxyFor({ server: { baseUrl: '', upstreamUrl: UPSTREAM } });
    const api = apiProxyFor({ server: { baseUrl: '/api', upstreamUrl: UPSTREAM } });
    const at = (proxy: typeof root, path: string): string | undefined => proxy?.(new URL(`${ORIGIN}${path}`))?.href;

    expect(at(root, '/healthz')).toBe(`${UPSTREAM}/healthz`);
    expect(at(root, '/readyz?verbose=1')).toBe(`${UPSTREAM}/readyz?verbose=1`);
    expect(at(api, '/api/healthz')).toBe(`${UPSTREAM}/healthz`);
    expect(at(api, '/api/readyz')).toBe(`${UPSTREAM}/readyz`);
    for (const path of ['/healthz/x', '/readyz/x', '/healthzz', '/health', '/health/x', '/api/health']) {
      expect(at(root, path), path).toBeUndefined();
      expect(at(api, path), path).toBeUndefined();
    }
  });

  it("leave /health and /health/x to the app, where the health extension's guard answers", async () => {
    const middleware = createMiddleware({
      server: { baseUrl: '', upstreamUrl: UPSTREAM },
      auth: { privateRoutes: [] },
      extensions: [HEALTH],
    });

    const [healthz, health, under] = await Promise.all([
      middleware(visit('/healthz')),
      middleware(visit('/health')),
      middleware(visit('/health/sleep')),
    ]);

    expect(healthz.headers.get('x-middleware-rewrite')).toBe(`${UPSTREAM}/healthz`);
    expect(health.headers.get('x-middleware-rewrite')).toBeNull();
    expect(health.headers.get('location')).toBe(`${ORIGIN}/user`);
    expect(under.headers.get('location')).toBe(`${ORIGIN}/user`);
  });
});
