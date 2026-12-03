// SPDX-License-Identifier: AGPL-3.0-or-later

/** The directives an app may add sources to, in the order the policy lists them. */
const SOURCE_DIRECTIVES = [
  'script-src',
  'style-src',
  'img-src',
  'font-src',
  'connect-src',
  'media-src',
  'frame-src',
  'worker-src',
] as const;

export type CspDirective = (typeof SOURCE_DIRECTIVES)[number];

/** Sources an app adds to the framework's policy, by directive (e.g. an analytics host in connect-src). */
export type CspAdditions = Partial<Record<CspDirective, readonly string[]>>;

/** The random bytes behind each request's nonce. */
const NONCE_BYTES = 16;

/**
 * The framework's own needs, whatever the app turns on. Scripts run only with the request's nonce, or
 * when a trusted script loaded them ('strict-dynamic'); styles stay inline because components set
 * style attributes. The API is same-origin, so 'self' covers it and its WebSocket. Nothing here names
 * a third party: a provider's hosts come in only with the feature that needs them (`CspFeatures`), or
 * from the extension or app that loads it (an extension's or the config's `contentSecurityPolicy`).
 */
const BASE_SOURCES: Record<CspDirective, readonly string[]> = {
  'script-src': ["'self'", "'strict-dynamic'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'", 'data:'],
  'connect-src': ["'self'"],
  'media-src': ["'self'", 'blob:'],
  'frame-src': [],
  'worker-src': ["'self'", 'blob:'],
};

/** The framework features that reach a third party, each on only when the app's config needs it. */
export interface CspFeatures {
  /** reCAPTCHA on the sign-in pages (`auth.recaptchaSiteKey`). */
  recaptcha?: boolean;
  /** Markdown's remote images (any https host) and YouTube embeds (`app.remoteMedia`). */
  remoteMedia?: boolean;
  /** The signed-in user's Gravatar (`app.gravatar`, in an app with accounts). */
  gravatar?: boolean;
}

const CSP_FEATURES = ['recaptcha', 'remoteMedia', 'gravatar'] as const satisfies readonly (keyof CspFeatures)[];

/** The sources each feature adds. Browsers with 'strict-dynamic' ignore a script host; older ones fall back to it. */
const FEATURE_SOURCES: Record<(typeof CSP_FEATURES)[number], CspAdditions> = {
  recaptcha: {
    'script-src': ['https://www.google.com', 'https://www.gstatic.com'],
    'frame-src': ['https://www.google.com'],
  },
  remoteMedia: { 'img-src': ['https:'], 'frame-src': ['https://www.youtube.com'] },
  gravatar: { 'img-src': ['https://www.gravatar.com'] },
};

/** A fresh base64 nonce for one response. */
export function mintNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Whether a build should ask the browser to upgrade insecure requests: not in development, and not
 * when the app says its public origin is plain http (`NEXT_PUBLIC_APP_URI=http://…`, as a production
 * build served for e2e on 127.0.0.1 is). Unset, a production build upgrades, as it always has.
 */
export function upgradesInsecure(development: boolean, appUri: string | undefined): boolean {
  return !development && !(appUri ?? '').trim().toLowerCase().startsWith('http://');
}

/**
 * The Content-Security-Policy for one response. Development adds what Next's dev server needs:
 * eval for fast refresh, and its WebSocket.
 */
export function contentSecurityPolicy({
  nonce,
  development,
  additions = [],
  features = {},
  upgradeInsecure = !development,
}: {
  nonce: string;
  development: boolean;
  /** Sources the app and its extensions add, merged. */
  additions?: readonly CspAdditions[];
  /** The third-party features the app uses; none by default. */
  features?: CspFeatures;
  /**
   * Whether the browser upgrades the page's http requests to https: on in production, off in
   * development, and off for a production build served over plain http (an e2e run on
   * 127.0.0.1), where an upgrade breaks every same-origin request (see `upgradesInsecure`).
   */
  upgradeInsecure?: boolean;
}): string {
  const extra: CspAdditions = {
    'script-src': [`'nonce-${nonce}'`, ...(development ? ["'unsafe-eval'"] : [])],
    'connect-src': development ? ['ws:'] : [],
  };
  const enabled = CSP_FEATURES.filter((feature) => features[feature] === true).map((feature) => FEATURE_SOURCES[feature]);
  const layers = [BASE_SOURCES, extra, ...enabled, ...additions];
  const directives = SOURCE_DIRECTIVES.map((directive) => {
    const sources = new Set(layers.flatMap((layer) => layer[directive] ?? []));
    // A directive left empty would fall back to default-src ('self'); none at all is the intent.
    return `${directive} ${sources.size === 0 ? "'none'" : [...sources].join(' ')}`;
  });
  return [
    "default-src 'self'",
    ...directives,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(upgradeInsecure ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
