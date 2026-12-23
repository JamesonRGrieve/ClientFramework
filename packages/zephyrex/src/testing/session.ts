// SPDX-License-Identifier: AGPL-3.0-or-later
import { CSRF_COOKIE } from '@zephyrex/auth';
import { deleteCookie, setCookie } from 'cookies-next/client';

const COOKIE_PATH = { path: '/' };

/**
 * Give the test browser a session, as a sign-in leaves one: the readable CSRF cookie beside the
 * HttpOnly session cookie. Hooks that need a session only ask the API while it is set.
 * `token` tells sessions apart: each sign-in sets a new one. Returns the cleanup that signs out again.
 */
export function withSession(token = 'csrf-test'): () => void {
  setCookie(CSRF_COOKIE, token, COOKIE_PATH);
  return () => {
    deleteCookie(CSRF_COOKIE, COOKIE_PATH);
  };
}

/**
 * Sign the test browser out, for a test of what a signed-out visitor sees: the Vitest setup starts
 * every test signed in (`zephyrex/testing/setup`). Returns the cleanup that signs in again.
 */
export function withoutSession(): () => void {
  deleteCookie(CSRF_COOKIE, COOKIE_PATH);
  return () => {
    withSession();
  };
}
