// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Category 2: Cookie security attributes.
 *
 * Security invariant: authentication cookies (jwt, auth-team, invitation, email, href) must be
 * set with HttpOnly, Secure and SameSite.
 *
 * This test scans every setCookie / cookies.set call that names an auth cookie and checks the
 * options in the ten lines that follow it.
 */
import { describe, expect, it } from 'vitest';
import { applicationSources, sourceText } from '../sourceFiles';

const AUTH_COOKIE_NAMES = ['jwt', 'auth-team', 'invitation', 'email', 'href'];
/** How many lines from the call the options are looked for in. */
const OPTIONS_WINDOW = 10;

interface AuthCookieCall {
  /** file:line of the call. */
  where: string;
  name: string;
  /** The call's line and the lines after it, where its options are. */
  context: string;
}

/** The auth cookie names a cookie-setting line mentions; none for any other line. */
function namedCookies(line: string): string[] {
  if (!line.includes('setCookie(') && !line.includes('cookies.set(')) {
    return [];
  }
  return AUTH_COOKIE_NAMES.filter((name) => line.includes(`'${name}'`) || line.includes(`"${name}"`));
}

function authCookieCalls(files: string[]): AuthCookieCall[] {
  return files.flatMap((file) => {
    const lines = sourceText(file).split('\n');
    return [...lines.entries()].flatMap(([i, line]) =>
      namedCookies(line).map((name) => ({
        where: `${file}:${i + 1}`,
        name,
        context: lines.slice(i, i + OPTIONS_WINDOW).join('\n'),
      })),
    );
  });
}

/** The calls whose options carry neither spelling of the attribute. */
function missing(calls: AuthCookieCall[], attribute: string, spelled: string): string[] {
  return calls
    .filter((call) => !call.context.includes(attribute) && !call.context.includes(spelled))
    .map((call) => `${call.where} — cookie "${call.name}" missing ${attribute}`);
}

describe('Cookie security attributes', () => {
  const calls = authCookieCalls(applicationSources());

  it('auth-related setCookie calls must include httpOnly', () => {
    const violations = missing(calls, 'httpOnly', 'HttpOnly');
    expect(
      violations,
      [
        'COOKIE SECURITY: Auth cookies set without httpOnly flag:',
        ...violations,
        'Without httpOnly, JavaScript (including XSS payloads) can read auth cookies.',
      ].join('\n'),
    ).toHaveLength(0);
  });

  it('setCookie calls for auth cookies must include secure flag in production', () => {
    const violations = missing(calls, 'secure', 'Secure');
    expect(
      violations,
      [
        'COOKIE SECURITY: Auth cookies set without secure flag:',
        ...violations,
        'Without secure, cookies can be sent over plain HTTP and intercepted.',
      ].join('\n'),
    ).toHaveLength(0);
  });

  it('setCookie calls must include sameSite', () => {
    const violations = missing(calls, 'sameSite', 'SameSite');
    expect(
      violations,
      [
        'CSRF: Auth cookies set without sameSite flag:',
        ...violations,
        'Without sameSite, cookies are sent on cross-origin requests, enabling CSRF.',
      ].join('\n'),
    ).toHaveLength(0);
  });
});
