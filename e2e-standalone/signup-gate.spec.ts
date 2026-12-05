// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';

/**
 * The sign-up gate reads REGISTRATION_MODE and SIGNUP_DISABLED_PATH from the running server's env, not
 * the build's. Unit tests inject the gate; only a built proxy, started with and without the settings,
 * proves they arrive (the 2026-12-05 case: a production app set closed and still served sign-up).
 */
const REGISTER = '/user/register';
const WAITLIST = '/waitlist';
const HTTP_OK = 200;
const REDIRECT_STATUSES = [307, 308];

test('a server started with REGISTRATION_MODE=closed sends sign-up to SIGNUP_DISABLED_PATH', async ({ request }, info) => {
  const origin = String(info.config.metadata['closedOrigin']);
  const response = await request.get(`${origin}${REGISTER}`, { maxRedirects: 0 });
  expect(REDIRECT_STATUSES).toContain(response.status());
  expect(new URL(response.headers()['location'] ?? '', origin).pathname).toBe(WAITLIST);
  // Signing in is never turned away.
  const login = await request.get(`${origin}/user/login`, { maxRedirects: 0 });
  expect(login.status()).toBe(HTTP_OK);
});

test('a server started without the settings serves sign-up', async ({ request }, info) => {
  const origin = String(info.config.metadata['openOrigin']);
  const response = await request.get(`${origin}${REGISTER}`, { maxRedirects: 0 });
  expect(response.status()).toBe(HTTP_OK);
});
