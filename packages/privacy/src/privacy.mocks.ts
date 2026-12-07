// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory legal-hold server for the package's tests and stories (never compiled into dist): the
// routes and shapes of the server's privacy extension, refusing as it does.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import { LEGAL_HOLD_ENDPOINT, type LegalHold } from './legalHoldApi';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

/** Who the mock server says placed and released holds. */
export const ROOT = 'root';
const RequestSchema = z.object({ reason: z.string() });

/** Two users' holds: one in place, one released; any other user has never been held. */
export function privacyFixture(): { holds: LegalHold[] } {
  return {
    holds: [
      {
        user_id: 'held-user',
        held: true,
        reason: 'Subpoena 2026-114',
        placed_by_user_id: ROOT,
        placed_at: '2026-11-02T10:00:00',
        released_by_user_id: null,
        released_at: null,
        release_reason: null,
      },
      {
        user_id: 'released-user',
        held: false,
        reason: 'Audit',
        placed_by_user_id: ROOT,
        placed_at: '2026-09-01T10:00:00',
        released_by_user_id: ROOT,
        released_at: '2026-10-01T10:00:00',
        release_reason: 'Audit closed',
      },
    ],
  };
}

export type PrivacyStore = ReturnType<typeof privacyFixture>;

const never = (userId: string): LegalHold => ({ user_id: userId, held: false });

/** The legal-hold routes over `store`: a second hold is a conflict, releasing none is not found. */
export function privacyHandlers(store: PrivacyStore = privacyFixture()): RequestHandler[] {
  const holdOf = (userId: string): LegalHold => store.holds.find((hold) => hold.user_id === userId) ?? never(userId);
  const keep = (hold: LegalHold): LegalHold => {
    store.holds = [...store.holds.filter((row) => row.user_id !== hold.user_id), hold];
    return hold;
  };
  const reasonOf = async (request: Request): Promise<string | null> => {
    const parsed = RequestSchema.safeParse(await request.json());
    return parsed.success && parsed.data.reason.trim() !== '' ? parsed.data.reason : null;
  };
  const refuse = (status: number, detail: string): Response => HttpResponse.json({ detail }, { status });
  return [
    http.get(`*${LEGAL_HOLD_ENDPOINT}/:userId`, ({ params: { userId } }) => HttpResponse.json(holdOf(String(userId)))),
    http.post(`*${LEGAL_HOLD_ENDPOINT}/:userId/release`, async ({ params: { userId }, request }) => {
      const id = String(userId);
      const reason = await reasonOf(request);
      const hold = holdOf(id);
      if (reason === null) {
        return refuse(HTTP_UNPROCESSABLE, 'A reason is required');
      }
      if (!hold.held) {
        return refuse(HTTP_NOT_FOUND, `${id} is not under a legal hold`);
      }
      return HttpResponse.json(
        keep({ ...hold, held: false, released_by_user_id: ROOT, released_at: versionStamp(), release_reason: reason }),
      );
    }),
    http.post(`*${LEGAL_HOLD_ENDPOINT}/:userId`, async ({ params: { userId }, request }) => {
      const id = String(userId);
      const reason = await reasonOf(request);
      if (reason === null) {
        return refuse(HTTP_UNPROCESSABLE, 'A reason is required');
      }
      if (holdOf(id).held) {
        return refuse(HTTP_CONFLICT, `${id} is already under a legal hold`);
      }
      return HttpResponse.json(
        keep({ ...never(id), held: true, reason, placed_by_user_id: ROOT, placed_at: versionStamp() }),
      );
    }),
  ];
}
