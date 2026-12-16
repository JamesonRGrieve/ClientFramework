// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { authEmailVerificationExtension as registered } from 'zephyrex/extensions/auth_email_verification';
import { EmailVerification } from './EmailVerification';
import { VerifyEmail } from './VerifyEmail';

/** Where verify links land; point the server's EMAIL_VERIFICATION_BASE_URL at `<app><authPath>` + this. */
export const VERIFY_EMAIL_PATH = '/verify-email';

// First on the account page, before the sign-in sections (two-factor, passkeys, sessions) at 20.
const EMAIL_PRIORITY = 10;

/**
 * The auth_email_verification client extension, for an app's `extensions`: the page a verify link
 * opens (`<authPath>/verify-email`, which needs no session) and the account page's email section,
 * which sends the link.
 */
export const authEmailVerificationExtension: ZephyrexClientExtension = {
  ...registered,
  authPages: [{ path: VERIFY_EMAIL_PATH, component: VerifyEmail }],
  managementTabs: [{ id: 'email', label: 'Email address', component: EmailVerification, priority: EMAIL_PRIORITY }],
};
