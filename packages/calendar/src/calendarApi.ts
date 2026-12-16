// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { StaleWriteError, useClient, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';
import {
  AccountSchema,
  type AvailabilityShare,
  type Booked,
  BookedSchema,
  type CalendarAccount,
  type CalendarService,
  type FreeTime,
  FreeTimeSchema,
  ShareSchema,
} from './calendarModel';

export const CALENDARS_ENDPOINT = '/v1/calendars';
const ACCOUNTS = `${CALENDARS_ENDPOINT}/accounts`;
const SHARES = `${CALENDARS_ENDPOINT}/shares`;
const SHARED_WITH_ME = `${CALENDARS_ENDPOINT}/shared-with-me`;

const AccountListSchema = z.object({ accounts: z.array(AccountSchema) });
const ShareListSchema = z.object({ shares: z.array(ShareSchema) });

/** A change to a share refused because it changed since it was read (412). */
export const STALE_SHARE = 'That share changed since you opened it. It now shows as it stands: look again, then try again.';
/** A disconnect refused because the calendar changed since it was read (412). */
export const STALE_ACCOUNT =
  'That calendar changed since you opened it. It now shows as it stands: look again, then try again.';

/** `write`, with a refusal as stale put in plain words (`stale`). */
async function asRead(write: Promise<unknown>, stale: string): Promise<void> {
  try {
    await write;
  } catch (error) {
    throw error instanceof StaleWriteError ? new Error(stale, { cause: error }) : error;
  }
}

/** The signed-in user's own calendars. */
export function useCalendarAccounts(): SWRResponse<CalendarAccount[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<CalendarAccount[]>(
    useProtectedKey(ACCOUNTS),
    async () => AccountListSchema.parse(await client.get(ACCOUNTS)).accounts,
  );
}

/** Whom the user shares their availability with. */
export function useAvailabilityShares(): SWRResponse<AvailabilityShare[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<AvailabilityShare[]>(
    useProtectedKey(SHARES),
    async () => ShareListSchema.parse(await client.get(SHARES)).shares,
  );
}

/** Who shares their availability with the user, and who lets them book. */
export function useSharedWithMe(): SWRResponse<AvailabilityShare[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<AvailabilityShare[]>(
    useProtectedKey(SHARED_WITH_ME),
    async () => ShareListSchema.parse(await client.get(SHARED_WITH_ME)).shares,
  );
}

/** A type, not an interface: it is sent as a JSON body, whose type needs an index signature. */
export type NewAccount = {
  provider: CalendarService;
  label: string;
  calendar_url?: string;
  username?: string;
  password?: string;
  calendar_id?: string;
};

/** A type, not an interface: it is sent as a JSON body. */
export type FreeRequest = {
  user_ids: string[];
  first_day: string;
  days: number;
  duration_minutes: number;
  day_start: string;
  day_end: string;
  timezone: string;
};

/** A type, not an interface: it is sent as a JSON body. */
export type BookRequest = {
  title: string;
  start: string;
  end: string;
  location?: string;
  user_ids: string[];
};

export const calendarApi = {
  connect: async (client: ZephyrexClient, account: NewAccount): Promise<CalendarAccount> =>
    AccountSchema.parse(await client.post(ACCOUNTS, account)),
  /**
   * Disconnects a calendar, against the calendar as read: STALE_ACCOUNT if it changed. A server
   * older than e7f57867 sends no version, and there the disconnect goes unguarded, as it did.
   */
  disconnect: async (client: ZephyrexClient, seen: CalendarAccount): Promise<void> => {
    const path = `${ACCOUNTS}/${encodeURIComponent(seen.id)}/remove`;
    const { updated_at: version } = seen;
    await asRead(
      version === undefined || version === null || version === ''
        ? client.post(path, {})
        : client.postGuarded(path, {}, { updated_at: version }),
      STALE_ACCOUNT,
    );
  },
  /** Shares with someone not yet shared with. */
  share: async (client: ZephyrexClient, viewerUserId: string, canBook: boolean): Promise<void> => {
    await client.post(SHARES, { viewer_user_id: viewerUserId, can_book: canBook });
  },
  /** Whether someone already shared with may book, against the share as read: STALE_SHARE if it changed. */
  changeShare: async (client: ZephyrexClient, seen: AvailabilityShare, canBook: boolean): Promise<void> => {
    await asRead(client.postGuarded(SHARES, { viewer_user_id: seen.user_id, can_book: canBook }, seen), STALE_SHARE);
  },
  /** Stops a share, against the share as read: STALE_SHARE if it changed. */
  unshare: async (client: ZephyrexClient, seen: AvailabilityShare): Promise<void> => {
    await asRead(client.postGuarded(`${SHARES}/${encodeURIComponent(seen.user_id)}/remove`, {}, seen), STALE_SHARE);
  },
  findFree: async (client: ZephyrexClient, request: FreeRequest): Promise<FreeTime> =>
    FreeTimeSchema.parse(await client.post(`${CALENDARS_ENDPOINT}/free`, request)),
  book: async (client: ZephyrexClient, request: BookRequest): Promise<Booked> =>
    BookedSchema.parse(await client.post(`${CALENDARS_ENDPOINT}/book`, request)),
};
