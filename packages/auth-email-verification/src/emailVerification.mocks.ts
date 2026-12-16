// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory email verification server for the package's tests and stories (never compiled into
// dist): the user route, and /send as the server answers it. A verified address is answered
// already_verified and sends nothing; past the hourly limit /send is a 429 that asks for a minute.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { EMAIL_VERIFICATION_ENDPOINT } from './verificationApi';

const HTTP_TOO_MANY_REQUESTS = 429;
/** Long enough that the client's one short retry of a write never fires. */
const RETRY_AFTER_SECONDS = '60';

/** The signed-in user, by default with an address not yet verified. */
export const FIXTURE_USER = { id: 'user-ada', email: 'ada@example.test', first_name: 'Ada' };

/** The account as the server holds it, and the links sent so far. */
export interface EmailVerificationStore {
  verified: boolean;
  /** Links /send has sent; at `limit`, it refuses. */
  sent: number;
  limit: number;
}

export const emailVerificationStore = (changes: Partial<EmailVerificationStore> = {}): EmailVerificationStore => ({
  verified: false,
  sent: 0,
  limit: 5,
  ...changes,
});

/** The user route and /send over `store`. */
export function emailVerificationHandlers(store: EmailVerificationStore = emailVerificationStore()): RequestHandler[] {
  return [
    http.get('*/v1/user', () =>
      HttpResponse.json({
        user: {
          ...FIXTURE_USER,
          email_verified: store.verified,
          email_verified_at: store.verified ? '2026-12-16T07:00:00Z' : null,
        },
      }),
    ),
    http.post(`*${EMAIL_VERIFICATION_ENDPOINT}/send`, () => {
      if (store.verified) {
        return HttpResponse.json({ status: 'already_verified' });
      }
      if (store.sent >= store.limit) {
        return HttpResponse.json(
          { detail: 'Too many verify links were sent; try again later' },
          { status: HTTP_TOO_MANY_REQUESTS, headers: { 'Retry-After': RETRY_AFTER_SECONDS } },
        );
      }
      store.sent += 1;
      return HttpResponse.json({ status: 'sent' });
    }),
  ];
}
