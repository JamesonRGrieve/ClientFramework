// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { authEmailVerificationExtension as registered } from 'zephyrex/extensions/auth_email_verification';
import { EmailVerification } from './EmailVerification';
import { authEmailVerificationExtension } from './extension';
import { VerifyEmail } from './VerifyEmail';

describe('authEmailVerificationExtension', () => {
  it('is the registered auth_email_verification extension, with its verify page and account section', () => {
    expect(authEmailVerificationExtension).toMatchObject({
      name: 'auth_email_verification',
      serverExtension: 'auth_email_verification',
    });
    expect(authEmailVerificationExtension.displayName).toBe(registered.displayName);
    // The link opens in whatever browser reads the mail, signed in or not.
    expect(authEmailVerificationExtension.authPages).toEqual([{ path: '/verify-email', component: VerifyEmail }]);
    expect(authEmailVerificationExtension.managementTabs).toEqual([
      { id: 'email', label: 'Email address', component: EmailVerification, priority: 10 },
    ]);
  });
});
