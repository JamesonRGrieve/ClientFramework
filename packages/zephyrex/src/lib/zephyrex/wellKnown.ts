// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where the middleware answers the two files every site is asked for. */
export const SECURITY_TXT_PATH = '/.well-known/security.txt';
export const ROBOTS_TXT_PATH = '/robots.txt';

/** RFC 9116 asks for an Expires under a year away: re-dated each time the server starts. */
const SECURITY_TXT_DAYS = 364;
const MS_PER_DAY = 86_400_000;

/**
 * A config value written into a line of one of these files: a line break would add lines of its own
 * (a second Contact, an `Allow: /` for a private route), so it is refused when the file is built,
 * when the server starts.
 */
function oneLine(setting: string, value: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error(`${setting} ${JSON.stringify(value)} holds a line break; it must be a single line.`);
  }
  return value;
}

/**
 * The site's security.txt (RFC 9116): who to tell about a vulnerability, and the policy for doing so.
 * Only an app that names a contact has one: a made-up address is worse than none.
 */
export function securityTxt({
  contact,
  policy,
  origin,
  now,
}: {
  /** `mailto:` or `https:` (a bare address is taken as email). */
  contact: string;
  policy?: string | undefined;
  /** The app's public origin, for the Canonical line; none when unknown. */
  origin?: string | undefined;
  now: Date;
}): string {
  const expires = new Date(now.getTime() + SECURITY_TXT_DAYS * MS_PER_DAY);
  oneLine('The security.txt contact', contact);
  oneLine('The security.txt policy', policy ?? '');
  oneLine('The app origin', origin ?? '');
  const lines = [
    `Contact: ${/^(mailto|https?):/.test(contact) ? contact : `mailto:${contact}`}`,
    `Expires: ${expires.toISOString()}`,
    ...(policy === undefined || policy === '' ? [] : [`Policy: ${policy}`]),
    'Preferred-Languages: en',
    ...(origin === undefined || origin === '' ? [] : [`Canonical: ${origin.replace(/\/$/, '')}${SECURITY_TXT_PATH}`]),
  ];
  return `${lines.join('\n')}\n`;
}

/** What crawlers are always kept out of: the API, and a person's account pages. */
const ROBOTS_DISALLOWED = ['/api/', '/v1/', '/user/'];

/**
 * What every site of ours tells crawlers about its content (Zephyrex SOP, Search Engines and
 * Indexing, operator 2026-12-26): answers in search and AI search may use it, training may not.
 */
const CONTENT_SIGNAL = 'search=yes, ai-input=yes, ai-train=no';

/**
 * Crawlers kept off the whole site by name. OpenAI's training crawler is banned on every site of
 * ours (operator, 2026-12-26: "gptbot gets banned"); its search and on-request fetchers
 * (OAI-SearchBot, ChatGPT-User) fall under `*` and stay allowed. A crawler follows only the group
 * that names it, so these groups carry no other rule.
 */
const ROBOTS_BANNED = ['GPTBot'];

/**
 * A private route's Disallow paths, on whole path segments as the session guard matches it
 * (`underRoute`): `/book` itself and everything under `/book/`, never `/bookmarks`, which a bare
 * `Disallow: /book` would block too, since robots.txt rules are plain prefixes. `$` ends a path
 * as Google's and Bing's crawlers read it; one that doesn't know it reads a literal `$` and leaves
 * only the bare `/book` page out of the rule, and that page still needs a session.
 */
const disallowedPaths = (route: string): string[] => {
  const base = route.replace(/\/+$/, '');
  return base === '' ? ['/'] : [`${base}$`, `${base}/`];
};

/**
 * The framework's robots.txt, for an app that opts in (`security.robotsTxt`): everything public
 * may be crawled, but not the API, the account pages or the app's private routes; the content
 * signal (search and AI answers yes, training no); GPTBot kept off the whole site; and where the
 * sitemap is, when the app serves one.
 */
export function robotsTxt({
  privateRoutes = [],
  sitemap,
}: {
  /** `auth.privateRoutes`: path prefixes that need a signed-in user, so nothing a crawler can read. */
  privateRoutes?: readonly string[] | undefined;
  /** The sitemap's full URL; none when the app serves no sitemap or its origin is unknown. */
  sitemap?: string | undefined;
}): string {
  const disallowed = [
    ...new Set([
      ...ROBOTS_DISALLOWED,
      ...privateRoutes.flatMap((route) => disallowedPaths(oneLine('auth.privateRoutes entry', route))),
    ]),
  ];
  oneLine('The sitemap URL', sitemap ?? '');
  return [
    'User-agent: *',
    `Content-Signal: ${CONTENT_SIGNAL}`,
    'Allow: /',
    ...disallowed.map((path) => `Disallow: ${path}`),
    ...ROBOTS_BANNED.flatMap((agent) => ['', `User-agent: ${agent}`, 'Disallow: /']),
    ...(sitemap === undefined ? [] : ['', `Sitemap: ${sitemap}`]),
    '',
  ].join('\n');
}
