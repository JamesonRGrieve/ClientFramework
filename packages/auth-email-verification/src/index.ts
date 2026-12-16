// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's auth_email_verification extension (zephyrex[auth-email-verification]):
// the account page's email section, which sends a verify link, and the page the link opens.
export { authEmailVerificationExtension, VERIFY_EMAIL_PATH } from './extension';
export { EmailVerification, TOO_MANY_LINKS } from './EmailVerification';
export { EMAIL_CHANGED, LINK_INCOMPLETE, LINK_SPENT, VerifyEmail } from './VerifyEmail';
export {
  EMAIL_VERIFICATION_ENDPOINT,
  type RedeemAnswer,
  redeemVerification,
  type SendAnswer,
  sendVerification,
} from './verificationApi';
