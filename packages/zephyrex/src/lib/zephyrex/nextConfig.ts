// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NextConfig } from 'next';

type Headers = Awaited<ReturnType<NonNullable<NextConfig['headers']>>>;

/**
 * An app's next.config with what only next.config can do for the framework's security headers (the
 * middleware sets the rest on every page): no `X-Powered-By`, and nosniff on the static files the
 * middleware's matcher skips. The app's own `headers()` are kept, after these.
 */
export function zephyrexNextConfig(config: NextConfig = {}): NextConfig {
  return {
    ...config,
    poweredByHeader: false,
    async headers(): Promise<Headers> {
      const own = config.headers === undefined ? [] : await config.headers();
      return [{ source: '/_next/static/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] }, ...own];
    },
  };
}
