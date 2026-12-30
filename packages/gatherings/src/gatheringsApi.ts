// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// The gatherings routes (zephyrex[gatherings], /v1/gatherings): every action but creating one is a
// POST that names the gathering as the page read it (If-Match), so nobody answers a time they have
// not seen, and the server answers the gathering as it stands.

import type { SWRResponse } from 'swr';
import {
  type JsonBody,
  RateLimitError,
  StaleWriteError,
  useClient,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import type { z } from 'zod';
import {
  type Answer,
  type Booked,
  BookedSchema,
  type Gathering,
  GatheringListSchema,
  GatheringSchema,
} from './gatheringsModel';

export const GATHERINGS_ENDPOINT = '/v1/gatherings';
const MINE = `${GATHERINGS_ENDPOINT}/mine`;

/** What the page says when the gathering changed since it was read: the page now shows it as it stands. */
export const STALE_GATHERING =
  'The gathering changed since you opened it. It now shows as it stands: look again, then try again.';

/** What the page says when the server holds back a change that would notify people too often (429). */
export const TOO_MANY_NOTICES =
  'That would notify people more often than allowed in an hour, so nothing was saved. Try again later.';

const gatheringPath = (id: string, action?: string): string =>
  `${GATHERINGS_ENDPOINT}/${encodeURIComponent(id)}${action === undefined ? '' : `/${action}`}`;

/** The user's gatherings, hosted or invited to: those to come soonest first, or past ones latest first. */
export function useMyGatherings(past = false): SWRResponse<Gathering[], Error, undefined> {
  const client = useClient();
  const params = { past: String(past) };
  return useTypedSWR<Gathering[]>(
    useProtectedKey(MINE, params),
    async () => GatheringListSchema.parse(await client.get(MINE, params)).gatherings,
  );
}

/** One gathering as the user sees it; nothing until there is an id. */
export function useGathering(id: string | null): SWRResponse<Gathering, Error, undefined> {
  const client = useClient();
  const path = id === null ? null : gatheringPath(id);
  return useTypedSWR<Gathering>(useProtectedKey(path), async () =>
    GatheringSchema.parse(await client.get(gatheringPath(id ?? ''))),
  );
}

/** A type, not an interface: it is sent as a JSON body, whose type needs an index signature. Times carry their zone. */
export type NewGathering = {
  title: string;
  place: string | null;
  details: string | null;
  starts_at: string;
  ends_at: string;
  capacity: number | null;
  guests_see_each_other: boolean;
  user_ids: string[];
};

/** What the host may change: only the fields sent change, and null clears a place, details or capacity. */
export type GatheringChanges = Partial<Omit<NewGathering, 'user_ids'>>;

/** The details of a gathering as the form sends them, without whom to invite (a change never invites). */
export const detailsOf = (gathering: NewGathering): GatheringChanges => ({
  title: gathering.title,
  place: gathering.place,
  details: gathering.details,
  starts_at: gathering.starts_at,
  ends_at: gathering.ends_at,
  capacity: gathering.capacity,
  guests_see_each_other: gathering.guests_see_each_other,
});

/** A gathering action, guarded by the gathering as read; a stale one says so in the page's words. */
async function guardedPost<T>(
  client: ZephyrexClient,
  seen: Gathering,
  action: string,
  body: JsonBody,
  schema: z.ZodType<T>,
): Promise<T> {
  try {
    return schema.parse(await client.postGuarded(gatheringPath(seen.id, action), body, seen));
  } catch (error) {
    if (error instanceof StaleWriteError) {
      throw new Error(STALE_GATHERING, { cause: error });
    }
    if (error instanceof RateLimitError) {
      throw new Error(TOO_MANY_NOTICES, { cause: error });
    }
    throw error;
  }
}

/** A gathering action that answers the gathering as it now stands. */
const guarded = async (client: ZephyrexClient, seen: Gathering, action: string, body: JsonBody): Promise<Gathering> =>
  guardedPost(client, seen, action, body, GatheringSchema);

/** A write's outcome for the page: what the server answered, or why it failed in words to show. */
export type Settled<T> = { ok: true; value: T } | { ok: false; problem: string };

/** Waits for `writing`, turning a failure into its message (or `fallback` when it has none). */
export async function settle<T>(writing: Promise<T>, fallback: string): Promise<Settled<T>> {
  try {
    return { ok: true, value: await writing };
  } catch (error) {
    return { ok: false, problem: error instanceof Error && error.message !== '' ? error.message : fallback };
  }
}

export const gatheringsApi = {
  /** Makes a gathering with the caller as its host, inviting `user_ids`. */
  create: async (client: ZephyrexClient, gathering: NewGathering): Promise<Gathering> =>
    GatheringSchema.parse(await client.post(GATHERINGS_ENDPOINT, gathering)),
  /** The host changes the gathering; a new time asks every guest again. */
  change: async (client: ZephyrexClient, seen: Gathering, changes: GatheringChanges): Promise<Gathering> =>
    guarded(client, seen, 'details', changes),
  /** The host calls it off; it stays readable. Calling it off again notifies no one and retries the calendars that refused. */
  cancel: async (client: ZephyrexClient, seen: Gathering): Promise<Gathering> => guarded(client, seen, 'cancel', {}),
  invite: async (client: ZephyrexClient, seen: Gathering, userIds: string[]): Promise<Gathering> =>
    guarded(client, seen, 'invite', { user_ids: userIds }),
  uninvite: async (client: ZephyrexClient, seen: Gathering, userId: string): Promise<Gathering> =>
    guarded(client, seen, 'uninvite', { user_id: userId }),
  /** A guest answers for themselves, against the time they were shown. */
  answer: async (client: ZephyrexClient, seen: Gathering, answer: Answer, note: string | null): Promise<Gathering> =>
    guarded(client, seen, 'answer', { answer, note }),
  /** A guest proposes another time. */
  propose: async (
    client: ZephyrexClient,
    seen: Gathering,
    proposal: { starts_at: string; ends_at: string; note: string | null },
  ): Promise<Gathering> => guarded(client, seen, 'proposals', proposal),
  /** The host accepts a proposal (moving the gathering, asking everyone again) or declines it. */
  answerProposal: async (client: ZephyrexClient, seen: Gathering, proposalId: string, accept: boolean): Promise<Gathering> =>
    guarded(client, seen, `proposals/${encodeURIComponent(proposalId)}/answer`, { accept }),
  /**
   * Puts it in the caller's first connected calendar, where it follows changes and calling off; the
   * host may put it in consenting guests' calendars too.
   */
  book: async (client: ZephyrexClient, seen: Gathering, includeGuests = false): Promise<Booked> =>
    guardedPost(client, seen, 'book', { include_guests: includeGuests }, BookedSchema),
};
