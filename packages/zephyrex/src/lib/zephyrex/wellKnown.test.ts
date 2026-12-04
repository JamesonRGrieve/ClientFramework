// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { robotsTxt, securityTxt } from './wellKnown';

const NOW = new Date('2026-12-04T00:00:00.000Z');

describe('securityTxt', () => {
  it('names the contact, an expiry under a year away, the policy and the canonical address', () => {
    const text = securityTxt({
      contact: 'security@example.com',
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
      'Disallow: /team',
      '',
      'Sitemap: https://app.example.com/sitemap.xml',
      '',
    ]);
  });
});
