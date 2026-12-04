// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where the middleware answers the two files every site is asked for. */
export const SECURITY_TXT_PATH = '/.well-known/security.txt';
export const ROBOTS_TXT_PATH = '/robots.txt';

/** RFC 9116 asks for an Expires under a year away: re-dated each time the server starts. */
const SECURITY_TXT_DAYS = 364;
const MS_PER_DAY = 86_400_000;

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
  const lines = [
    `Contact: ${/^(mailto|https?):/.test(contact) ? contact : `mailto:${contact}`}`,
    `Expires: ${expires.toISOString()}`,
    ...(policy === undefined || policy === '' ? [] : [`Policy: ${policy}`]),
    'Preferred-Languages: en',
    ...(origin === undefined || origin === '' ? [] : [`Canonical: ${origin.replace(/\/$/, '')}${SECURITY_TXT_PATH}`]),
  ];
  return `${lines.join('\n')}\n`;
}

/**
 * The default robots.txt: everything public may be crawled, but not the API or a person's account
 * pages. An app with its own sets `app.robotsTxt: false` and serves its own.
 */
export function robotsTxt(): string {
  return ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /v1/', 'Disallow: /user/', ''].join('\n');
}
