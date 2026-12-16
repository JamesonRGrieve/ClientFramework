// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import { type GuardedSave, recordApi, useClient, useGuardedSave, useList, useUser, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const FEEDBACK_ENDPOINT = '/v1/feedback';

const optionalText = z.string().nullable().optional();

/** A user's rating of a message, for judging (and training) the agent that wrote it. Only its author changes it. */
export const FeedbackSchema = z.object({
  id: z.string(),
  message_id: z.string(),
  user_id: optionalText,
  /** The user's note; the rating alone is sent with none. */
  content: z.string(),
  /** Helpful (true), not helpful (false), or neither (null). */
  positive: z.boolean().nullable().optional(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type Feedback = z.infer<typeof FeedbackSchema>;

/** A rating is made on a message, with a note; a change sends only the rating. */
const feedbackRecords = recordApi<
  Feedback,
  { message_id: string; content: string; positive: boolean },
  Partial<Pick<Feedback, 'positive'>>
>({ endpoint: FEEDBACK_ENDPOINT, resource: 'feedback', schema: FeedbackSchema });

/** The feedback the signed-in user has given, on any message; nothing is asked before they are known. */
export function useMyFeedback(): SWRResponse<Feedback[], Error, undefined> {
  const { data: user } = useUser();
  return useList(FEEDBACK_ENDPOINT, 'feedbacks', FeedbackSchema, {
    params: { user_id: user?.id ?? '' },
    enabled: user !== undefined,
  });
}

/** Rates a message as the user, with no note. */
export async function rateMessage(client: ZephyrexClient, messageId: string, positive: boolean): Promise<void> {
  await feedbackRecords.create(client, { message_id: messageId, content: '', positive });
}

export interface FeedbackActions {
  /** `update.save(feedback, { positive })`: change the user's rating, guarded by it as loaded. */
  update: GuardedSave<Feedback>;
  /** `remove.save(feedback, {})`: withdraw it, guarded by it as loaded. */
  remove: GuardedSave<Feedback>;
}

/**
 * The writes to the user's own feedback. Its list is held mounted here (the page's own reads share
 * it), so each write is taken through by it.
 */
export function useFeedbackActions(): FeedbackActions {
  const client = useClient();
  useMyFeedback();
  const update = useCallback(
    async (seen: Feedback, changes: Partial<Feedback>): Promise<void> => {
      await feedbackRecords.update(client, seen, { positive: changes.positive });
    },
    [client],
  );
  const remove = useCallback(
    async (seen: Feedback): Promise<void> => {
      await feedbackRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, FeedbackSchema), remove: useGuardedSave(remove, FeedbackSchema) };
}
