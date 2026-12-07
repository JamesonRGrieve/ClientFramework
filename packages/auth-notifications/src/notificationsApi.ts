// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import { type Notification as InboxNotification, StaleWriteError, useClient, useNotifications } from 'zephyrex';
import { z } from 'zod';

/** The user's deliveries: each notification as it reached them, with its read and acknowledged state. */
export const USER_NOTIFICATIONS_ENDPOINT = '/v1/user-notifications';

const DeliverySchema = z.object({
  acknowledged: z.boolean(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

/**
 * Acknowledge one delivered notification (PATCH /v1/user-notifications/{id}/acknowledge), guarded by
 * the delivery as loaded, as marking it read is. Acknowledging only ever sets the flag, so when the
 * delivery changed first it is acknowledged against its current version, unless it already is.
 */
export function useAcknowledgeNotification(): (notification: InboxNotification) => Promise<void> {
  const client = useClient();
  const { mutate } = useNotifications();
  return useCallback(
    async (notification: InboxNotification): Promise<void> => {
      const path = `${USER_NOTIFICATIONS_ENDPOINT}/${encodeURIComponent(notification.id)}/acknowledge`;
      try {
        await client.patch(path, {}, notification.delivery);
      } catch (failure) {
        if (!(failure instanceof StaleWriteError) || failure.current === null) {
          throw failure;
        }
        const current = DeliverySchema.parse(failure.current);
        if (!current.acknowledged) {
          await client.patch(path, {}, current);
        }
      }
      await mutate();
    },
    [client, mutate],
  );
}
