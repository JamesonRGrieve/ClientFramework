// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// Which agents are writing a reply in a conversation (AGInteractive, qq #811): read when the
// conversation opens, again on the feed's reply.started and reply.ended, and now and then, as a turn
// may end without a message or a frame may be missed.

import type { SWRResponse } from 'swr';
import { ApiError, useClient, useProtectedKey, useTypedSWR } from 'zephyrex';
import { z } from 'zod';

export const REPLYING_ENDPOINT = '/v1/invocation-instance/replying';
/** How often an open conversation asks again who is replying. */
const REPLYING_REFRESH_MS = 3000;
const HTTP_NOT_FOUND = 404;

export const ReplySchema = z.object({
  /** The agent writing; the reader may not be allowed to see the agent itself, so it may have no name here. */
  agent_id: z.string(),
  /** The message being answered. */
  message_id: z.string().nullable().optional(),
  since: z.string().nullable().optional(),
});
export type Reply = z.infer<typeof ReplySchema>;

const RepliesSchema = z.object({ replying: z.array(ReplySchema) });

export const replyingPath = (conversationId: string): string => `${REPLYING_ENDPOINT}/${encodeURIComponent(conversationId)}`;

/** The replies being written in a conversation; none for one the user can't read (the server's 404). */
export function useReplying(conversationId: string): SWRResponse<Reply[], Error, undefined> {
  const client = useClient();
  const path = replyingPath(conversationId);
  return useTypedSWR<Reply[]>(
    useProtectedKey(path),
    async () => {
      try {
        return RepliesSchema.parse(await client.get(path)).replying;
      } catch (error) {
        if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
          return [];
        }
        throw error;
      }
    },
    { refreshInterval: REPLYING_REFRESH_MS },
  );
}
