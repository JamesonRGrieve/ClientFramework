// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { zephyrexNextConfig } from './nextConfig';

const STATIC = { source: '/_next/static/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] };

describe('zephyrexNextConfig', () => {
  it('drops X-Powered-By and gives the static files nosniff', async () => {
    const config = zephyrexNextConfig();
    expect(config.poweredByHeader).toBe(false);
    await expect(config.headers?.()).resolves.toEqual([STATIC]);
  });

  it('keeps the app’s own settings, and its headers after these', async () => {
    const own = { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] };
    const config = zephyrexNextConfig({ output: 'standalone', headers: async () => Promise.resolve([own]) });
    expect(config.output).toBe('standalone');
    await expect(config.headers?.()).resolves.toEqual([STATIC, own]);
  });
});
