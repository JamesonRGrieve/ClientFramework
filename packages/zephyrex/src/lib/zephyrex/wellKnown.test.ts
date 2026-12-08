// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { robotsTxt, securityTxt } from './wellKnown';

const CONTACT = 'security@example.com';
const NOW = new Date('2026-12-04T00:00:00.000Z');

describe('securityTxt', () => {
  it('names the contact, an expiry under a year away, the policy and the canonical address', () => {
    const text = securityTxt({
      contact: CONTACT,
      policy: 'https://example.com/security',
      origin: 'https://app.example.com/',
      now: NOW,
    });
    expect(text.split('\n')).toEqual([
      'Contact: mailto:security@example.com',
      'Expires: 2027-12-03T00:00:00.000Z',
      'Policy: https://example.com/security',
      'Preferred-Languages: en',
      'Canonical: https://app.example.com/.well-known/security.txt',
      '',
    ]);
  });

  it('keeps a contact URL as given and leaves out what is unknown', () => {
    const text = securityTxt({ contact: 'https://example.com/report', now: NOW });
    expect(text).toContain('Contact: https://example.com/report\n');
    expect(text).not.toContain('Policy:');
    expect(text).not.toContain('Canonical:');
  });

  it.each([
    ['contact', { contact: `${CONTACT}\nContact: mailto:attacker@example.org` }],
    ['policy', { contact: CONTACT, policy: 'https://example.com/p\r\nPolicy: https://evil.example' }],
    ['origin', { contact: CONTACT, origin: 'https://app.example.com\nCanonical: https://evil.example' }],
  ])('refuses a %s that would add lines of its own', (_, fields) => {
    expect(() => securityTxt({ ...fields, now: NOW })).toThrow('holds a line break');
  });
});

describe('robotsTxt', () => {
  it('allows the site and keeps crawlers out of the API and account pages', () => {
    expect(robotsTxt({})).toBe('User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /v1/\nDisallow: /user/\n');
  });

  it('keeps crawlers out of the app’s private routes too, and names the sitemap', () => {
    const text = robotsTxt({ privateRoutes: ['/team', '/user/'], sitemap: 'https://app.example.com/sitemap.xml' });
    expect(text.split('\n')).toEqual([
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /v1/',
      'Disallow: /user/',
      'Disallow: /team$',
      'Disallow: /team/',
      'Disallow: /user$',
      '',
      'Sitemap: https://app.example.com/sitemap.xml',
      '',
    ]);
  });

  it('keeps a private route to whole path segments, as the session guard does: /book, not /bookmarks', () => {
    const disallowed = robotsTxt({ privateRoutes: ['/book', '/store/'] })
      .split('\n')
      .filter((line) => line.startsWith('Disallow: '));

    expect(disallowed).toEqual(
      expect.arrayContaining(['Disallow: /book$', 'Disallow: /book/', 'Disallow: /store$', 'Disallow: /store/']),
    );
    // A bare prefix rule would keep crawlers off /bookmarks and /storefront too.
    expect(disallowed).not.toContain('Disallow: /book');
    expect(disallowed).not.toContain('Disallow: /store');
  });

  it('refuses a private route or sitemap that would add lines of its own', () => {
    expect(() => robotsTxt({ privateRoutes: ['/team\nAllow: /team'] })).toThrow(
      'auth.privateRoutes entry "/team\\nAllow: /team" holds a line break',
    );
    expect(() => robotsTxt({ sitemap: 'https://app.example.com/s.xml\nAllow: /' })).toThrow('holds a line break');
  });
});
