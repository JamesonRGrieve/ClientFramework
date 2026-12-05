// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, type CspFeatures, cspFor, mintNonce, upgradesInsecure } from './contentSecurityPolicy';

const ANALYTICS = 'https://analytics.example.org';
const UPGRADE = 'upgrade-insecure-requests';
const SCRIPT_SRC = 'script-src';
const GOOGLE = 'https://www.google.com';

const directive = (policy: string, name: string): string[] =>
  policy
    .split('; ')
    .find((entry) => entry.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) ?? [];

describe('contentSecurityPolicy', () => {
  it('runs scripts only by nonce or from a trusted script, with no plugins, framing or base rewrites', () => {
    const policy = contentSecurityPolicy({ nonce: 'abc', development: false });
    const scripts = directive(policy, SCRIPT_SRC);
    expect(scripts).toEqual(expect.arrayContaining(["'self'", "'strict-dynamic'", "'nonce-abc'"]));
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain(UPGRADE);
    expect(policy).not.toContain('unsafe-eval');
  });

  it('upgrades insecure requests in production, but not for a build served over plain http', () => {
    expect(upgradesInsecure(false, undefined)).toBe(true);
    expect(upgradesInsecure(false, 'https://cule.app')).toBe(true);
    // An e2e run serves the production build on http://127.0.0.1, where an upgrade breaks every request.
    expect(upgradesInsecure(false, 'http://127.0.0.1:1210')).toBe(false);
    expect(upgradesInsecure(true, 'https://cule.app')).toBe(false);
    expect(contentSecurityPolicy({ nonce: 'n', development: false, upgradeInsecure: false })).not.toContain(UPGRADE);
  });

  it('names no third party until a feature needs one', () => {
    const policy = contentSecurityPolicy({ nonce: 'n', development: false });
    expect(directive(policy, SCRIPT_SRC)).toEqual(["'self'", "'strict-dynamic'", "'nonce-n'"]);
    expect(directive(policy, 'img-src')).toEqual(["'self'", 'data:', 'blob:']);
    expect(directive(policy, 'frame-src')).toEqual(["'none'"]);
  });

  it('lets in each feature’s hosts only when it is on', () => {
    const policy = (features: CspFeatures): string => contentSecurityPolicy({ nonce: 'n', development: false, features });
    const recaptcha = policy({ recaptcha: true });
    expect(directive(recaptcha, SCRIPT_SRC)).toEqual(expect.arrayContaining([GOOGLE, 'https://www.gstatic.com']));
    expect(directive(recaptcha, 'frame-src')).toEqual([GOOGLE]);
    expect(directive(recaptcha, 'img-src')).not.toContain('https:');

    const media = policy({ remoteMedia: true });
    expect(directive(media, 'img-src')).toContain('https:');
    expect(directive(media, 'frame-src')).toEqual(['https://www.youtube.com']);
    expect(directive(media, SCRIPT_SRC)).not.toContain(GOOGLE);

    expect(directive(policy({ gravatar: true }), 'img-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://www.gravatar.com',
    ]);
  });

  it('allows what the dev server needs only in development', () => {
    const policy = contentSecurityPolicy({ nonce: 'n', development: true });
    expect(directive(policy, SCRIPT_SRC)).toContain("'unsafe-eval'");
    expect(directive(policy, 'connect-src')).toContain('ws:');
    expect(policy).not.toContain(UPGRADE);
  });

  it('adds the app’s and its extensions’ sources without repeating the framework’s', () => {
    const policy = contentSecurityPolicy({
      nonce: 'n',
      development: false,
      additions: [{ 'connect-src': ["'self'", ANALYTICS] }, { 'frame-src': ['https://js.stripe.com'] }],
    });
    expect(directive(policy, 'connect-src')).toEqual(["'self'", ANALYTICS]);
    expect(directive(policy, 'frame-src')).toEqual(['https://js.stripe.com']);
  });
});

describe('cspFor', () => {
  const ADDITIONS = [{ 'connect-src': [ANALYTICS] }];

  it('builds the same policy as contentSecurityPolicy, with each response’s nonce in place', () => {
    const policyFor = cspFor({ development: false, features: { recaptcha: true }, additions: ADDITIONS });
    for (const nonce of ['abc', 'xyz==']) {
      expect(policyFor(nonce)).toBe(
        contentSecurityPolicy({ nonce, development: false, features: { recaptcha: true }, additions: ADDITIONS }),
      );
    }
    expect(directive(policyFor('xyz=='), SCRIPT_SRC)).toContain("'nonce-xyz=='");
  });

  it.each([
    ['a second directive', 'https://cdn.example.org; script-src *'],
    ['a second source', 'https://cdn.example.org *'],
    ['a second policy', 'https://cdn.example.org, script-src *'],
    ['a line break', 'https://cdn.example.org\nscript-src *'],
    ['nothing', ''],
  ])('refuses an added source carrying %s when the policy is built', (_, source) => {
    expect(() => cspFor({ development: false, additions: [{ 'img-src': [source] }] })).toThrow('is not a single source');
  });
});

describe('mintNonce', () => {
  it('is fresh base64 each time', () => {
    const first = mintNonce();
    expect(first).toMatch(/^[\w+/]+=*$/);
    expect(mintNonce()).not.toBe(first);
  });
});
