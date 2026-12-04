// SPDX-License-Identifier: AGPL-3.0-or-later

/** An app's choices about the security headers every page carries (`server.securityHeaders`). */
export interface SecurityHeadersConfig {
  /**
   * Strict-Transport-Security in production (default true). False for an edition served over plain
   * HTTP, on a LAN say, where HSTS would lock browsers out of it.
   */
  hsts?: boolean;
  /**
   * Permissions-Policy entries by feature, over the defaults (camera, geolocation and microphone
   * off): `{ microphone: '(self)' }` for an app that records.
   */
  permissions?: Readonly<Record<string, string>>;
}

/** Features no app uses unless it says so. */
const DEFAULT_PERMISSIONS: Readonly<Record<string, string>> = { camera: '()', geolocation: '()', microphone: '()' };

/** Two years, subdomains included: what HSTS preload lists ask for. */
const HSTS = 'max-age=63072000; includeSubDomains';

/**
 * The security headers beside the CSP on every response the middleware finishes: no MIME sniffing,
 * no framing (for browsers that predate the CSP's frame-ancestors), a referrer that stops at the
 * origin cross-site, the app's Permissions-Policy, and HSTS in production unless turned off.
 */
export function securityHeaders(
  config: SecurityHeadersConfig | undefined,
  { production }: { production: boolean },
): [name: string, value: string][] {
  const permissions = { ...DEFAULT_PERMISSIONS, ...config?.permissions };
  return [
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    [
      'Permissions-Policy',
      Object.entries(permissions)
        .map(([feature, allow]) => `${feature}=${allow}`)
        .join(', '),
    ],
    ...(production && config?.hsts !== false ? [['Strict-Transport-Security', HSTS] as [string, string]] : []),
  ];
}
