// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// Read-only links to a conversation, for people without an account (AGInfrastructure#89,
// AGInteractive#39). Only the owner shares; a share's token is shown once, when it is made, and goes
// in a link's fragment (after #), never its path or query, which logs and Referer headers repeat.

import type { SWRResponse } from 'swr';
import { serverInstant, useClient, useList, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';
import { type ConversationFile, ConversationFileSchema } from './conversationFile';
import { CONVERSATION_ENDPOINT } from './conversationsApi';

export const SHARE_ENDPOINT = `${CONVERSATION_ENDPOINT}/share`;
/** Where a share link opens: a page of its own, outside the signed-in conversation pages. */
export const SHARED_PATH = '/shared/conversation';
/** How long a share lasts when its owner doesn't say: the server's default. */
export const DEFAULT_SHARE_DAYS = 30;
/** How often an open conversation asks again whether it is shared. */
const STATUS_REFRESH_MS = 30_000;

const stamp = z.string().nullable().optional();

/** One of the owner's shares, as listed: never its token. */
export const ShareSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  expires_at: stamp,
  created_at: stamp,
  updated_at: stamp,
});
export type Share = z.infer<typeof ShareSchema>;

/** A share just made: the only time its token is given. */
const SharedSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  expires_at: stamp,
  token: z.string(),
});
export type Shared = z.infer<typeof SharedSchema>;

const ShareStatusSchema = z.object({ shared_since: stamp });

const sharePath = (id: string): string => `${SHARE_ENDPOINT}/${encodeURIComponent(id)}`;
const statusPath = (conversationId: string): string => `${SHARE_ENDPOINT}/in/${encodeURIComponent(conversationId)}`;

/** Whether a share is still live at `now`: no end, or an end still ahead. */
export const isLive = ({ expires_at: ends }: Pick<Share, 'expires_at'>, now: number = Date.now()): boolean =>
  ends === null || ends === undefined || serverInstant(ends).getTime() > now;

/** The owner's live shares of one conversation, newest first. */
export function useShares(conversationId: string): SWRResponse<Share[], Error, undefined> {
  return useList(SHARE_ENDPOINT, 'conversation_shares', ShareSchema, {
    params: { conversation_id: conversationId },
    sort: (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''),
  });
}

/**
 * Since when a conversation has a live share link, or null when it has none: told to everyone in it,
 * not only the owner (operator, 2026-12-29). Asked again on the feed's share frames and now and then,
 * as a share that runs out sends none.
 */
export function useShareStatus(conversationId: string): SWRResponse<string | null, Error, undefined> {
  const client = useClient();
  const path = statusPath(conversationId);
  return useTypedSWR<string | null>(
    useProtectedKey(path),
    async () => ShareStatusSchema.parse(await client.get(path)).shared_since ?? null,
    { refreshInterval: STATUS_REFRESH_MS },
  );
}

/**
 * Shares a conversation of the user's. `expiresAt` undefined: the server's default
 * (`DEFAULT_SHARE_DAYS`); null: until the share is ended. The server answers 403 to anyone but the
 * owner, 422 to a time already past, 409 past 10000 messages or 20 live shares.
 */
export async function shareConversation(
  client: ZephyrexClient,
  conversationId: string,
  expiresAt: string | null | undefined,
): Promise<Shared> {
  // Left out, not null: the server tells the two apart (its default, or no end).
  const body =
    expiresAt === undefined
      ? { conversation_id: conversationId }
      : { conversation_id: conversationId, expires_at: expiresAt };
  return SharedSchema.parse(await client.post(`${SHARE_ENDPOINT}/new`, body));
}

/** Ends a share, held to the row as it was read. */
export async function endShare(client: ZephyrexClient, share: Share): Promise<void> {
  await client.delete(sharePath(share.id), share);
}

/**
 * What a token shares, read without signing in: the messages written up to when it was made, one
 * edited since marked `withheld`. Every share that is unknown, ended or expired answers the same 404.
 */
export async function openShare(client: ZephyrexClient, token: string): Promise<ConversationFile> {
  return ConversationFileSchema.parse(await client.post(`${SHARE_ENDPOINT}/open`, { token }));
}

/** The link a share opens at: the token after #, so it never reaches a server log or a Referer. */
export const shareLink = (origin: string, token: string): string => `${origin}${SHARED_PATH}#${encodeURIComponent(token)}`;

/** The token a share link carries in its fragment, or null when it carries none. */
export function tokenOf(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (raw === '') {
    return null;
  }
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}
