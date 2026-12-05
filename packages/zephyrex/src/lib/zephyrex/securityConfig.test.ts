// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { securityConfig } from './securityConfig';

const STRIPE = { 'frame-src': ['https://js.stripe.com'] };
const CONTACT = 'mailto:security@example.com';

describe('securityConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('applies the defaults to an app that sets nothing', () => {
    expect(securityConfig({})).toEqual({
      csp: undefined,
      headers: undefined,
      gravatar: true,
      remoteMedia: true,
      securityTxt: undefined,
      robotsTxt: undefined,
    });
  });

  it('reads every setting from config.security', () => {
    const resolved = securityConfig({
      security: {
        csp: STRIPE,
        headers: { hsts: false },
        thirdParty: { gravatar: false, remoteMedia: false },
        securityTxt: { contact: CONTACT, policy: 'https://example.com/policy' },
        robotsTxt: { sitemap: true },
      },
    });
    expect(resolved).toEqual({
      csp: STRIPE,
      headers: { hsts: false },
      gravatar: false,
      remoteMedia: false,
      securityTxt: { contact: CONTACT, policy: 'https://example.com/policy' },
      robotsTxt: { sitemap: true },
    });
    expect(securityConfig({ security: { robotsTxt: true } }).robotsTxt).toEqual({ sitemap: false });
    expect(securityConfig({ security: { robotsTxt: false } }).robotsTxt).toBeUndefined();
  });

  it('still reads the deprecated keys, the same way', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const resolved = securityConfig({
      contentSecurityPolicy: STRIPE,
      server: { securityHeaders: { hsts: false } },
      app: { gravatar: false, remoteMedia: false, securityContact: CONTACT, robotsTxt: true, sitemap: true },
    });
    expect(resolved).toEqual({
      csp: STRIPE,
      headers: { hsts: false },
      gravatar: false,
      remoteMedia: false,
      securityTxt: { contact: CONTACT, policy: undefined },
      robotsTxt: { sitemap: true },
    });
    // A sitemap without robots.txt turned on serves none, as before.
    expect(securityConfig({ app: { sitemap: true } }).robotsTxt).toBeUndefined();
    // An empty contact is no contact.
    expect(securityConfig({ app: { securityContact: '' } }).securityTxt).toBeUndefined();
  });

  it('refuses one setting under both its old and its new key', () => {
    expect(() => securityConfig({ contentSecurityPolicy: STRIPE, security: { csp: STRIPE } })).toThrow(
      'sets both contentSecurityPolicy and security.csp',
    );
    expect(() => securityConfig({ app: { sitemap: true }, security: { robotsTxt: true } })).toThrow(
      'sets both app.robotsTxt / app.sitemap and security.robotsTxt',
    );
  });

  it('names each deprecated key once, in development only', async () => {
    // A fresh module: the keys already named are remembered for the process.
    vi.resetModules();
    const fresh = (await import('./securityConfig')).securityConfig;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('NODE_ENV', 'production');
    fresh({ app: { remoteMedia: false } });
    expect(warn).not.toHaveBeenCalled();
    vi.stubEnv('NODE_ENV', 'development');
    fresh({ app: { remoteMedia: false } });
    fresh({ app: { remoteMedia: false } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[zephyrex] config app.remoteMedia is deprecated; set security.thirdParty.remoteMedia instead.',
    );
  });
});
