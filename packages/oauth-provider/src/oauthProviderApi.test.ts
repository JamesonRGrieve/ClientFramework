// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { ApiError } from 'zephyrex';
import {
  describeScope,
  grantScopes,
  isClosedRequest,
  needsFreshSignIn,
  type PendingAuthorization,
  redirectHost,
} from './oauthProviderApi';

const HTTP_NOT_FOUND = 404;
const HTTP_FORBIDDEN = 403;

const PENDING: PendingAuthorization = {
  request_id: 'r1',
  client_id: 'c1',
  client_name: 'Notes App',
  redirect_uri: 'https://app.example.com/callback',
  scopes: ['openid'],
  granted_scopes: [],
  prompt: [],
  max_age: null,
  expires_at: '2026-12-08T13:30:00Z',
};

describe('oauthProviderApi', () => {
  it('words the standard scopes, and names any other', () => {
    expect(describeScope('email')).toBe('See your email address');
    expect(describeScope('calendar.read')).toBe('Use “calendar.read”');
  });

  it("splits a grant's scopes", () => {
    expect(grantScopes({ id: 'g', client_id: 'c', client_name: 'A', scopes: ' openid  email ', created_at: '' })).toEqual([
      'openid',
      'email',
    ]);
  });

  it('needs a fresh sign-in for prompt=login or a max_age, and only then', () => {
    expect(needsFreshSignIn(PENDING)).toBe(false);
    expect(needsFreshSignIn({ ...PENDING, prompt: ['consent'] })).toBe(false);
    expect(needsFreshSignIn({ ...PENDING, prompt: ['login', 'consent'] })).toBe(true);
    expect(needsFreshSignIn({ ...PENDING, max_age: 0 })).toBe(true);
  });

  it("shows the redirect's host, or the address when it won't parse", () => {
    expect(redirectHost('https://app.example.com:8443/cb?x=1')).toBe('app.example.com:8443');
    expect(redirectHost('com.example.app:/cb')).toBe('com.example.app:/cb');
  });

  it('takes only a 404 as a closed request', () => {
    expect(isClosedRequest(new ApiError(HTTP_NOT_FOUND, '{"detail":"No pending authorization request"}'))).toBe(true);
    expect(isClosedRequest(new ApiError(HTTP_FORBIDDEN, '{"detail":"No"}'))).toBe(false);
    expect(isClosedRequest(new Error('boom'))).toBe(false);
  });
});
