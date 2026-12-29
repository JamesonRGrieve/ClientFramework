// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { z } from 'zod';
import { HTTP_STATUS } from '../api/httpStatus';
import { ApiError } from './client';
import { useClient } from './hooks';
import { type EventFrame, type EventStreamStatus, type RefusalVerdict, useEventStream } from './useEventStream';

const CONVERSATION_PATH = '/v1/conversation';
const MESSAGE_PATH = '/v1/message';
const SHARE_PATH = `${CONVERSATION_PATH}/share`;
const REPLYING_PATH = '/v1/invocation-instance/replying';
const THREAD = /^\/v1\/message\/[^/]+\/thread$/;
const CONVERSATION_DELETED = 'conversation.deleted';

/**
 * One conversation feed frame: what changed, never its content. `type` is `message.created`,
 * `message.updated`, `message.deleted`, `participant.removed`, `conversation.deleted`, `share.created`
 * or `share.deleted` (`id`: the conversation's), `reply.started` or `reply.ended` (`id`: the message
 * answered), or one an
 * extension announces on the same feed; `id` is the record's.
 */
export const ConversationFrameSchema = z.object({ type: z.string(), id: z.string() });
export type ConversationFrame = z.infer<typeof ConversationFrameSchema>;

export interface ConversationFeedOptions {
  /** Each frame, after the reads it touches are asked again: for an extension's own frame types. */
  onFrame?: (frame: ConversationFrame) => void;
  /** False to open nothing. Default true. */
  enabled?: boolean;
}

export interface ConversationFeed {
  status: EventStreamStatus;
  /**
   * The conversation was deleted, or the user was removed from it. The server just closes the
   * stream, so this is read from a `conversation.deleted` frame or from the conversation answering
   * 404 once the stream is refused. Nothing more will come.
   */
  ended: boolean;
}

/** A cache key's path and query, or null for a key that isn't a URL on this API. */
function keyParts(key: string | null, base: string): { path: string; query: URLSearchParams } | null {
  if (key?.startsWith(base) !== true) {
    return null;
  }
  const [path = '', query = ''] = key.slice(base.length).split('?', 2);
  return { path, query: new URLSearchParams(query) };
}

/** Whether a cached read, by its path and query, is one a change may have made stale. */
type StaleRead = (path: string, query: URLSearchParams) => boolean;

/** Which cached reads a frame (or a reconnect, with no frame) may have made stale. */
function staleReads(conversationId: string, frame: ConversationFrame | null): StaleRead {
  const conversation = `${CONVERSATION_PATH}/${conversationId}`;
  const ofConversation = (path: string): boolean => path === conversation || path.startsWith(`${conversation}/`);
  const messages = (path: string, query: URLSearchParams): boolean =>
    (path === MESSAGE_PATH && query.get('conversation_id') === conversationId) || THREAD.test(path);
  const shares = (path: string): boolean => path === `${SHARE_PATH}/in/${conversationId}` || path === SHARE_PATH;
  const replying = (path: string): boolean => path === `${REPLYING_PATH}/${conversationId}`;
  if (frame === null) {
    return (path, query) => ofConversation(path) || messages(path, query) || shares(path) || replying(path);
  }
  if (frame.type.startsWith('message.')) {
    // A reply also changes its parent's thread, whose id the frame doesn't carry: every thread is asked again.
    const message = `${MESSAGE_PATH}/${frame.id}`;
    return (path, query) => path === message || messages(path, query);
  }
  if (frame.type === 'participant.removed' || frame.type === CONVERSATION_DELETED) {
    return (path) => ofConversation(path);
  }
  if (frame.type.startsWith('reply.')) {
    // An agent started or ended a reply (`id`: the message answered); one may end without a message,
    // so the conversation's messages are asked again too.
    return (path, query) => replying(path) || messages(path, query);
  }
  if (frame.type.startsWith('share.')) {
    // A share made or ended: whether the conversation is shared, and its owner's list of shares.
    return shares;
  }
  return () => false;
}

/**
 * Follows a conversation's change feed (`GET /v1/conversation/{id}/events`) and asks again each
 * cached read a frame touches: the message (`/v1/message/{id}`), the threads, the conversation's
 * message lists, and on a participant or conversation change the conversation's own reads. On
 * every (re)connect all of them are asked again, as nothing missed is replayed.
 *
 * The stream ends without a final frame when the conversation is deleted or the user is removed:
 * a refused stream checks the conversation, and a 404 there ends the feed (`ended`).
 */
export function useConversationFeed(
  conversationId: string | null,
  { onFrame, enabled = true }: ConversationFeedOptions = {},
): ConversationFeed {
  const client = useClient();
  const { mutate } = useSWRConfig();

  const refresh = useCallback(
    (frame: ConversationFrame | null): void => {
      if (conversationId === null) {
        return;
      }
      const base = client.url('');
      const stale = staleReads(conversationId, frame);
      void mutate((key) => {
        const parts = keyParts(typeof key === 'string' ? key : null, base);
        return parts !== null && stale(parts.path, parts.query);
      });
    },
    [client, conversationId, mutate],
  );

  const handle = useCallback(
    ({ data }: EventFrame): 'end' | undefined => {
      const frame = ConversationFrameSchema.safeParse(data);
      if (!frame.success) {
        return undefined;
      }
      refresh(frame.data);
      onFrame?.(frame.data);
      return frame.data.type === CONVERSATION_DELETED && frame.data.id === conversationId ? 'end' : undefined;
    },
    [conversationId, onFrame, refresh],
  );

  const reconnected = useCallback(() => refresh(null), [refresh]);

  const refused = useCallback(async (): Promise<RefusalVerdict> => {
    if (conversationId === null) {
      return 'end';
    }
    try {
      await client.get(`${CONVERSATION_PATH}/${conversationId}`);
      return 'retry';
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_STATUS.NOT_FOUND) {
        // Gone, or no longer the user's: its own reads learn so too.
        refresh({ type: CONVERSATION_DELETED, id: conversationId });
        return 'end';
      }
      return 'retry';
    }
  }, [client, conversationId, refresh]);

  const path = conversationId === null ? null : `${CONVERSATION_PATH}/${conversationId}/events`;
  const status = useEventStream(path, handle, { onReconnect: reconnected, onRefused: refused, enabled });
  return { status, ended: status === 'ended' };
}
