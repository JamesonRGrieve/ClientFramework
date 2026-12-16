// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { useClient, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

/** The server's legal holds (the privacy extension): ROOT reads, places and releases them. */
export const LEGAL_HOLD_ENDPOINT = '/v1/privacy/legal-hold';
/** The longest reason the server takes for placing or releasing a hold. */
export const MAX_REASON = 2000;

export const legalHoldPath = (userId: string): string => `${LEGAL_HOLD_ENDPOINT}/${encodeURIComponent(userId)}`;

const optionalText = z.string().nullable().optional();

/** Whether a user's data is held, and the latest hold on it (in place, or the last one released). */
export const LegalHoldSchema = z.object({
  user_id: z.string(),
  held: z.boolean(),
  reason: optionalText,
  placed_by_user_id: optionalText,
  placed_at: optionalText,
  released_by_user_id: optionalText,
  released_at: optionalText,
  release_reason: optionalText,
  /** The hold's version: a release names it (If-Match). */
  updated_at: optionalText,
});
export type LegalHold = z.infer<typeof LegalHoldSchema>;

/** The hold on `userId`; nothing is asked until there is a user to look up. */
export function useLegalHold(userId: string | null): SWRResponse<LegalHold, Error, undefined> {
  const client = useClient();
  const path = userId === null || userId === '' ? null : legalHoldPath(userId);
  return useTypedSWR<LegalHold>(useProtectedKey(path), async () => LegalHoldSchema.parse(await client.get(path ?? '')));
}

/** Holds `userId`'s data, for `reason`: nothing of theirs is erased or purged until it is released. */
export async function placeLegalHold(client: ZephyrexClient, userId: string, reason: string): Promise<LegalHold> {
  return LegalHoldSchema.parse(await client.post(legalHoldPath(userId), { reason }));
}

/**
 * Releases the hold `seen` (as read), for `reason`: what fell due meanwhile is erased on the next
 * pass. A hold changed or replaced since it was read is not released: StaleWriteError, carrying the
 * hold as it stands.
 */
export async function releaseLegalHold(client: ZephyrexClient, seen: LegalHold, reason: string): Promise<LegalHold> {
  return LegalHoldSchema.parse(await client.postGuarded(`${legalHoldPath(seen.user_id)}/release`, { reason }, seen));
}
