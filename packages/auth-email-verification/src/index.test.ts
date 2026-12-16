// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/auth-email-verification', () => {
  it('publishes the verify page, the account section, their API and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'EMAIL_CHANGED',
        'EMAIL_VERIFICATION_ENDPOINT',
        'EmailVerification',
        'LINK_INCOMPLETE',
        'LINK_SPENT',
        'TOO_MANY_LINKS',
        'VERIFY_EMAIL_PATH',
        'VerifyEmail',
        'authEmailVerificationExtension',
        'redeemVerification',
        'sendVerification',
      ].sort(),
    );
    expect(published.EMAIL_VERIFICATION_ENDPOINT).toBe('/v1/auth/email-verification');
    expect(published.VERIFY_EMAIL_PATH).toBe('/verify-email');
  });
});
