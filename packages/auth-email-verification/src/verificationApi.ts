// SPDX-License-Identifier: AGPL-3.0-or-later
// Email verification (auth_email_verification): a signed-in user asks for a link to their current
// address (POST /send). The link lands on <authPath>/verify-email?token=…, which spends it once
// (POST /redeem, no session needed) and records the address as verified.
import { authRequest } from '@zephyrex/auth/lib/api';
import type { ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const EMAIL_VERIFICATION_ENDPOINT = '/v1/auth/email-verification';

const SendAnswerSchema = z.object({ status: z.enum(['sent', 'already_verified']) });
/** `sent`, or `already_verified` when the address is proved already and nothing was sent. */
export type SendAnswer = z.infer<typeof SendAnswerSchema>['status'];

/** Email the signed-in user a link that verifies their current address. */
export async function sendVerification(client: ZephyrexClient): Promise<SendAnswer> {
  return SendAnswerSchema.parse(await client.post(`${EMAIL_VERIFICATION_ENDPOINT}/send`, {})).status;
}

const RedeemAnswerSchema = z.object({ verified: z.boolean(), email: z.string() });
/** The address a link proved. */
export type RedeemAnswer = z.infer<typeof RedeemAnswerSchema>;

/**
 * Spend a verify link's `token`. The server answers 401 for a link unknown, spent or expired, and 409
 * when the account's email changed after the link was sent (the link is spent either way).
 */
export async function redeemVerification(authServer: string, token: string): Promise<RedeemAnswer> {
  return authRequest(`${authServer}${EMAIL_VERIFICATION_ENDPOINT}/redeem`, RedeemAnswerSchema, {
    method: 'POST',
    body: { token },
  });
}
