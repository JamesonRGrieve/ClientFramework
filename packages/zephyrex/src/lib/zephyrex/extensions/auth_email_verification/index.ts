// SPDX-License-Identifier: AGPL-3.0-or-later
import { createExtension } from '../createExtension';

// The verify-link page and the account page's email section ship in @zephyrex/auth-email-verification, which extends this entry.
export const authEmailVerificationExtension = createExtension('auth_email_verification', {
  displayName: 'Email Verification',
  description: 'Verify links that prove a signed-in user’s email address',
});
