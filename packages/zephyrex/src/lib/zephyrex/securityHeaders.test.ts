// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { securityHeaders } from './securityHeaders';

const HSTS = 'Strict-Transport-Security';
const asMap = (headers: [string, string][]): Map<string, string> => new Map(headers);

describe('securityHeaders', () => {
  it('sets nosniff, no framing, the referrer and the default permissions, and HSTS in production', () => {
    const headers = asMap(securityHeaders(undefined, { production: true }));
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headers.get('Permissions-Policy')).toBe('camera=(), geolocation=(), microphone=()');
    expect(headers.get(HSTS)).toBe('max-age=63072000; includeSubDomains');
  });

  it('sends no HSTS in development, or when the app turns it off', () => {
    expect(asMap(securityHeaders(undefined, { production: false })).has(HSTS)).toBe(false);
    expect(asMap(securityHeaders({ hsts: false }, { production: true })).has(HSTS)).toBe(false);
  });

  it('lets the app set a feature over the defaults, or add one', () => {
    const headers = asMap(securityHeaders({ permissions: { microphone: '(self)', payment: '()' } }, { production: false }));
    expect(headers.get('Permissions-Policy')).toBe('camera=(), geolocation=(), microphone=(self), payment=()');
  });
});
