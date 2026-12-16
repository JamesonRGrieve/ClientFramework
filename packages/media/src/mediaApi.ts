// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import { type SWRResponse, useSWRConfig } from 'swr';
import { ApiError, StaleWriteError, useClient, useProtectedKey, useTypedSWR } from 'zephyrex';
import { z } from 'zod';
import {
  type MediaItem,
  MediaItemSchema,
  PickSchema,
  type TonightPick,
  type Title,
  type WatchList,
  WatchListSchema,
} from './mediaModel';

export const WATCH_LISTS_ENDPOINT = '/v1/watch-lists';
const MINE = `${WATCH_LISTS_ENDPOINT}/mine`;
const SEARCH = `${WATCH_LISTS_ENDPOINT}/search`;
const listPath = (listId: string): string => `${WATCH_LISTS_ENDPOINT}/${encodeURIComponent(listId)}`;
const titlePath = (titleId: string): string => `${WATCH_LISTS_ENDPOINT}/titles/${encodeURIComponent(titleId)}`;
const HTTP_NOT_FOUND = 404;
/** The server's answer for a user the requester cannot see. */
const USER_NOT_FOUND = 'User not found';
/** A write refused because the title or list changed since it was read (412). */
export const STALE_WATCH_LIST =
  'Someone changed this since you opened it. The list now shows it as it stands: look again, then try again.';

/** The lists the signed-in user keeps or is on. */
export function useWatchLists(): SWRResponse<WatchList[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<WatchList[]>(
    useProtectedKey(MINE),
    async () => z.object({ lists: z.array(WatchListSchema) }).parse(await client.get(MINE)).lists,
  );
}

const SearchResultsSchema = z.object({ results: z.array(MediaItemSchema) });
const searchParams = (query: string): Record<string, string> => ({ q: query.trim(), kind: 'movie' });

/** Films in the catalogue matching `query`; nothing until there is one. */
export function useMediaSearch(query: string | null): SWRResponse<MediaItem[], Error, undefined> {
  const client = useClient();
  const params = query === null || query.trim() === '' ? null : searchParams(query);
  return useTypedSWR<MediaItem[]>(
    useProtectedKey(params === null ? null : SEARCH, params ?? undefined),
    async () => SearchResultsSchema.parse(await client.get(SEARCH, params ?? {})).results,
  );
}

/** Asks the catalogue for the films matching a query, as a type-ahead's `search`. */
export function useMediaSearcher(): (query: string) => Promise<MediaItem[]> {
  const client = useClient();
  return useCallback(
    async (query: string) => SearchResultsSchema.parse(await client.get(SEARCH, searchParams(query))).results,
    [client],
  );
}

/** Tonight's pick from the list. */
export function usePick(listId: string): SWRResponse<TonightPick, Error, undefined> {
  const client = useClient();
  const path = `${listPath(listId)}/pick`;
  return useTypedSWR<TonightPick>(useProtectedKey(path), async () => PickSchema.parse(await client.get(path)));
}

export interface WatchListActions {
  /** Starts a list the user keeps; resolves to its id. */
  start: (name: string) => Promise<string>;
  /** Adds someone to the list as read: refused (STALE_WATCH_LIST) if its members changed since. */
  share: (list: WatchList, userId: string) => Promise<void>;
  /** The keeper takes someone off, or a member leaves (their own id); guarded as `share`. */
  unshare: (list: WatchList, userId: string) => Promise<void>;
  add: (list: WatchList, mediaId: string) => Promise<void>;
  /** The writes to one title name it as read: refused (STALE_WATCH_LIST) if it changed since. */
  want: (list: WatchList, title: Title, want: boolean) => Promise<void>;
  watched: (list: WatchList, title: Title, watched: boolean) => Promise<void>;
  remove: (list: WatchList, title: Title) => Promise<void>;
}

/** The writes to the user's watch-lists, each refreshing the lists and the list's pick. */
export function useWatchListActions(): WatchListActions {
  const client = useClient();
  const { mutate } = useSWRConfig();
  const refresh = useCallback(
    async (listId: string | null): Promise<void> => {
      await Promise.all([
        mutate(client.url(MINE)),
        ...(listId === null ? [] : [mutate(client.url(`${listPath(listId)}/pick`))]),
      ]);
    },
    [client, mutate],
  );
  // A write refused as stale changed nothing: the lists are read again, and it says why.
  const guarded = useCallback(
    async (listId: string, write: Promise<unknown>): Promise<void> => {
      try {
        await write;
      } catch (error) {
        if (error instanceof StaleWriteError) {
          await refresh(listId);
          throw new Error(STALE_WATCH_LIST, { cause: error });
        }
        throw error;
      }
      await refresh(listId);
    },
    [refresh],
  );
  const start = useCallback(
    async (name: string): Promise<string> => {
      const made = WatchListSchema.parse(await client.post(WATCH_LISTS_ENDPOINT, { name }));
      await refresh(null);
      return made.id;
    },
    [client, refresh],
  );
  const share = useCallback(
    async (list: WatchList, userId: string): Promise<void> => {
      try {
        await guarded(list.id, client.postGuarded(`${listPath(list.id)}/members`, { user_id: userId }, list));
      } catch (error) {
        // The server answers 404 for someone the user can no longer see, and adds nobody.
        if (error instanceof ApiError && error.status === HTTP_NOT_FOUND && error.detail === USER_NOT_FOUND) {
          throw new Error('No such user: they may have left your teams.', { cause: error });
        }
        throw error;
      }
    },
    [client, guarded],
  );
  const unshare = useCallback(
    async (list: WatchList, userId: string): Promise<void> => {
      await guarded(
        list.id,
        client.postGuarded(`${listPath(list.id)}/members/${encodeURIComponent(userId)}/remove`, {}, list),
      );
    },
    [client, guarded],
  );
  const add = useCallback(
    async (list: WatchList, mediaId: string): Promise<void> => {
      await client.post(`${listPath(list.id)}/titles`, { media_id: mediaId });
      await refresh(list.id);
    },
    [client, refresh],
  );
  const want = useCallback(
    async (list: WatchList, title: Title, wants: boolean): Promise<void> => {
      await guarded(list.id, client.postGuarded(`${titlePath(title.title_id)}/want`, { want: wants }, title));
    },
    [client, guarded],
  );
  const watched = useCallback(
    async (list: WatchList, title: Title, seen: boolean): Promise<void> => {
      await guarded(list.id, client.postGuarded(`${titlePath(title.title_id)}/watched`, { watched: seen }, title));
    },
    [client, guarded],
  );
  const remove = useCallback(
    async (list: WatchList, title: Title): Promise<void> => {
      await guarded(list.id, client.postGuarded(`${titlePath(title.title_id)}/remove`, {}, title));
    },
    [client, guarded],
  );
  return { start, share, unshare, add, want, watched, remove };
}
