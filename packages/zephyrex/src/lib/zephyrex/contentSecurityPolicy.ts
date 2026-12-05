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
  /** Markdown's remote images (any https host) and YouTube embeds (`security.thirdParty.remoteMedia`). */
  remoteMedia?: boolean;
  /** The signed-in user's Gravatar (`security.thirdParty.gravatar`, in an app with accounts). */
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

/** Everything about a policy but its nonce: fixed for a config, so built once (`cspFor`). */
export interface CspOptions {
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
}

/**
 * A source is one token: whitespace would add sources and `;` or `,` a directive or a second policy,
 * so a value carrying them (a mistyped config, an env value pasted in) is refused when the policy is
 * built, not served.
 */
const SOURCE_TOKEN = /^[^\s;,]+$/;

/**
 * Throws, naming the source, its directive and `from` (who added it: "the app's config", "extension
 * 'payment'"), when `layer` holds a source that is not a single source.
 */
export function checkCspSources(layer: CspAdditions, from = 'an addition'): void {
  for (const directive of SOURCE_DIRECTIVES) {
    const bad = layer[directive]?.find((source) => !SOURCE_TOKEN.test(source));
    if (bad !== undefined) {
      throw new Error(
        `Content-Security-Policy ${directive} source ${JSON.stringify(bad)} from ${from} is not a single source.`,
      );
    }
  }
}

/** Stands in for the nonce while the policy is built; a nonce is base64, so never contains it. */
const NONCE_SLOT = '\u0000';

/**
 * The Content-Security-Policy for a config, as a function of the response's nonce. Everything but the
 * nonce is worked out here, once, so a request only joins three strings. Development adds what Next's
 * dev server needs: eval for fast refresh, and its WebSocket. Throws on an added source that is not a
 * single source (see `SOURCE_TOKEN`).
 */
export function cspFor({
  development,
  additions = [],
  features = {},
  upgradeInsecure = !development,
}: CspOptions): (nonce: string) => string {
  const extra: CspAdditions = {
    'script-src': [`'nonce-${NONCE_SLOT}'`, ...(development ? ["'unsafe-eval'"] : [])],
    'connect-src': development ? ['ws:'] : [],
  };
  const enabled = CSP_FEATURES.filter((feature) => features[feature] === true).map((feature) => FEATURE_SOURCES[feature]);
  for (const layer of additions) {
    checkCspSources(layer);
  }
  const layers = [BASE_SOURCES, extra, ...enabled, ...additions];
  const directives = SOURCE_DIRECTIVES.map((directive) => {
    const sources = new Set(layers.flatMap((layer) => layer[directive] ?? []));
    // A directive left empty would fall back to default-src ('self'); none at all is the intent.
    return `${directive} ${sources.size === 0 ? "'none'" : [...sources].join(' ')}`;
  });
  const [head = '', tail = ''] = [
    "default-src 'self'",
    ...directives,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(upgradeInsecure ? ['upgrade-insecure-requests'] : []),
  ]
    .join('; ')
    .split(NONCE_SLOT);
  return (nonce) => `${head}${nonce}${tail}`;
}

/** The Content-Security-Policy for one response (`cspFor`, for a single use). */
export function contentSecurityPolicy({ nonce, ...options }: CspOptions & { nonce: string }): string {
  return cspFor(options)(nonce);
}
