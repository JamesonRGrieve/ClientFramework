// SPDX-License-Identifier: AGPL-3.0-or-later
import { devWarning } from '../log';
import type { CspAdditions } from './contentSecurityPolicy';
import type { SecurityHeadersConfig } from './securityHeaders';

/**
 * An app's security settings, in one place (`config.security`). Every key is optional; the defaults:
 * - `csp`: no sources beyond the framework's own and those its features and extensions bring.
 * - `headers`: HSTS in production, and camera, geolocation and microphone off (see securityHeaders).
 * - `thirdParty.gravatar`: on; `false` keeps a user's email hash from reaching Gravatar.
 * - `thirdParty.remoteMedia`: on; `false` keeps markdown's remote images and YouTube embeds out.
 * - `securityTxt`: none; with a contact, `/.well-known/security.txt` (RFC 9116) is served.
 * - `robotsTxt`: off, so the app's own `app/robots.ts` answers; `true` or `{ sitemap: true }` has the
 *   middleware serve the framework's (it hides the app's own route for that path).
 * reCAPTCHA stays `auth.recaptchaSiteKey`: it configures sign-in, and the CSP follows it.
 */
export interface SecurityConfig {
  /** Sources the app adds to the Content-Security-Policy, e.g. an analytics host. */
  csp?: CspAdditions;
  /** The security headers every page carries beside the CSP. */
  headers?: SecurityHeadersConfig;
  /** The third parties the framework itself would reach. */
  thirdParty?: { gravatar?: boolean; remoteMedia?: boolean };
  /** Where to report a vulnerability (`mailto:` or `https:`; a bare address is email), and the policy. */
  securityTxt?: { contact: string; policy?: string };
  /** The framework's robots.txt (`{ sitemap: true }` when the app serves `/sitemap.xml`). */
  robotsTxt?: boolean | { sitemap?: boolean };
}

/** The settings with every default applied: what the middleware and pages read. */
export interface ResolvedSecurity {
  csp: CspAdditions | undefined;
  headers: SecurityHeadersConfig | undefined;
  gravatar: boolean;
  remoteMedia: boolean;
  securityTxt: { contact: string; policy: string | undefined } | undefined;
  robotsTxt: { sitemap: boolean } | undefined;
}

/** The keys the settings lived under before `security`, kept as deprecated aliases until every app moves. */
export interface LegacySecurityKeys {
  contentSecurityPolicy?: CspAdditions | undefined;
  server?: { securityHeaders?: SecurityHeadersConfig | undefined };
  app?: {
    gravatar?: boolean | undefined;
    remoteMedia?: boolean | undefined;
    securityContact?: string | undefined;
    securityPolicyUrl?: string | undefined;
    robotsTxt?: boolean | undefined;
    sitemap?: boolean | undefined;
  };
}

/** Old key names already warned about in this process: each is named once. */
const warned = new Set<string>();

/** In development, names a deprecated key and its new home, once per process. */
const warnDeprecated = (old: string, now: string): void => {
  if (process.env.NODE_ENV === 'production' || warned.has(old)) {
    return;
  }
  warned.add(old);
  devWarning(`config ${old} is deprecated; set ${now} instead.`);
};

/**
 * One setting from its new key or its deprecated one. Both set is refused: neither would silently win.
 * `present` says whether the old key was given at all (a group of old keys counts as one).
 */
function either<T>(
  now: string,
  value: T | undefined,
  old: string,
  present: boolean,
  legacy: () => T | undefined,
): T | undefined {
  if (!present) {
    return value;
  }
  if (value !== undefined) {
    throw new Error(`zephyrex: config sets both ${old} and ${now}; keep ${now} only.`);
  }
  warnDeprecated(old, now);
  return legacy();
}

const given = (...values: unknown[]): boolean => values.some((value) => value !== undefined);

/**
 * The app's security settings with the defaults applied, from `config.security` and, until every app
 * has moved, the deprecated keys it replaces. The only place those settings are read.
 */
export function securityConfig(config: { security?: SecurityConfig | undefined } & LegacySecurityKeys): ResolvedSecurity {
  const { security = {}, app = {} } = config;
  const csp = either(
    'security.csp',
    security.csp,
    'contentSecurityPolicy',
    given(config.contentSecurityPolicy),
    () => config.contentSecurityPolicy,
  );
  const headers = either(
    'security.headers',
    security.headers,
    'server.securityHeaders',
    given(config.server?.securityHeaders),
    () => config.server?.securityHeaders,
  );
  const gravatar = either(
    'security.thirdParty.gravatar',
    security.thirdParty?.gravatar,
    'app.gravatar',
    given(app.gravatar),
    () => app.gravatar,
  );
  const remoteMedia = either(
    'security.thirdParty.remoteMedia',
    security.thirdParty?.remoteMedia,
    'app.remoteMedia',
    given(app.remoteMedia),
    () => app.remoteMedia,
  );
  const securityTxt = either(
    'security.securityTxt',
    security.securityTxt,
    'app.securityContact / app.securityPolicyUrl',
    given(app.securityContact, app.securityPolicyUrl),
    () => ({
      contact: app.securityContact ?? '',
      ...(app.securityPolicyUrl === undefined ? {} : { policy: app.securityPolicyUrl }),
    }),
  );
  const robotsTxt = either(
    'security.robotsTxt',
    security.robotsTxt,
    'app.robotsTxt / app.sitemap',
    given(app.robotsTxt, app.sitemap),
    () => (app.robotsTxt === true ? { sitemap: app.sitemap === true } : false),
  );
  const contact = securityTxt?.contact ?? '';
  return {
    csp,
    headers,
    gravatar: gravatar !== false,
    remoteMedia: remoteMedia !== false,
    securityTxt:
      contact === '' ? undefined : { contact, policy: securityTxt?.policy === '' ? undefined : securityTxt?.policy },
    robotsTxt:
      robotsTxt === undefined || robotsTxt === false
        ? undefined
        : { sitemap: robotsTxt !== true && robotsTxt.sitemap === true },
  };
}
