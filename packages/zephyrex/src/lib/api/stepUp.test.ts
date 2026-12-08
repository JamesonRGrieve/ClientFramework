// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { ApiError } from './errors';
import { isStepUpRequired, StepUpRequiredError, stepUpRefusal } from './stepUp';

const WINDOW_SECONDS = 900;
const HTTP_UNAUTHORIZED = 401;
/** The server's detail when an action needs a recent sign-in (BLL_Auth/recent_auth.py). */
const STEP_UP_DETAIL = {
  code: 'step_up_required',
  message: 'To issue an API key, sign in again: it needs a sign-in within the last 15 minutes',
  max_age_seconds: WINDOW_SECONDS,
};
const STEP_UP_BODY = JSON.stringify({ detail: STEP_UP_DETAIL });

describe('stepUpRefusal', () => {
  it('reads the server’s step-up refusal, with its message and window', () => {
    const refusal = stepUpRefusal(STEP_UP_BODY);
    expect(refusal).toBeInstanceOf(StepUpRequiredError);
    expect(refusal?.message).toMatch(/^To issue an API key, sign in again/);
    expect(refusal?.maxAgeSeconds).toBe(WINDOW_SECONDS);
    expect(refusal?.status).toBe(HTTP_UNAUTHORIZED);
  });

  it('carries how the user may sign in again, when the server lists it', () => {
    const methods = {
      password: true,
      passkey: false,
      oauth: [{ id: 'google', name: 'Google' }],
      saml: [{ id: 'corp', name: 'Corp SSO' }],
    };
    const body = JSON.stringify({ detail: { ...STEP_UP_DETAIL, sign_in_methods: methods } });
    expect(stepUpRefusal(body)?.signInMethods).toEqual(methods);
    expect(stepUpRefusal(STEP_UP_BODY)?.signInMethods).toBeUndefined();
  });

  it('still reads a step-up whose sign-in methods it cannot read, without them', () => {
    const body = JSON.stringify({ detail: { ...STEP_UP_DETAIL, sign_in_methods: { password: 'yes' } } });
    const refusal = stepUpRefusal(body);
    expect(refusal).toBeInstanceOf(StepUpRequiredError);
    expect(refusal?.signInMethods).toBeUndefined();
  });

  it.each([
    ['an ended session', '{"detail":"Not authenticated"}'],
    ['another code', '{"detail":{"code":"token_expired","message":"Expired","max_age_seconds":900}}'],
    ['an empty body', ''],
    ['plain text', 'Unauthorized'],
  ])('reads %s as no step-up', (_case, body) => {
    expect(stepUpRefusal(body)).toBeNull();
  });
});

describe('isStepUpRequired', () => {
  it('tells a step-up refusal from any other error', () => {
    expect(isStepUpRequired(new StepUpRequiredError('Sign in again', WINDOW_SECONDS))).toBe(true);
    expect(isStepUpRequired(new ApiError({ status: HTTP_UNAUTHORIZED, detail: 'Not authenticated' }))).toBe(false);
    expect(isStepUpRequired(new Error('boom'))).toBe(false);
    expect(isStepUpRequired(null)).toBe(false);
  });

  it('takes a catch clause’s variable as it is, and narrows it', () => {
    const windowOf = (fail: () => void): number | null => {
      try {
        fail();
        return null;
      } catch (error) {
        // No cast: the guard is generic, so `unknown` goes in and a StepUpRequiredError comes out.
        return isStepUpRequired(error) ? error.maxAgeSeconds : null;
      }
    };
    expect(
      windowOf(() => {
        throw new StepUpRequiredError('Sign in again', WINDOW_SECONDS);
      }),
    ).toBe(WINDOW_SECONDS);
  });
});
