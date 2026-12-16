// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  ApiError,
  type GuardedSave,
  recordApi,
  serverInstant,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { z } from 'zod';

export const SUBSCRIPTION_ENDPOINT = '/v1/webhook-subscription';
export const DELIVERY_ENDPOINT = '/v1/webhook-delivery';

const HTTP_NOT_FOUND = 404;
/** How often a subscription's deliveries are read again: they move on in the background. */
const DELIVERY_REFRESH_MS = 10_000;

const optionalText = z.string().nullable().optional();

/**
 * An endpoint the user has events delivered to. Its signing secret is write-only: the server never
 * returns it.
 */
export const SubscriptionSchema = z.object({
  id: z.string(),
  user_id: optionalText,
  target_url: z.string(),
  /** Space-separated; `*` for every event. */
  event_types: z.string(),
  active: z.boolean(),
  // The row's version, sent back verbatim as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Subscription = z.infer<typeof SubscriptionSchema>;

export const DELIVERY_STATUSES = ['pending', 'delivered', 'dead'] as const;

/** One event queued for, or sent to, a subscription. Only the server writes it. */
export const DeliverySchema = z.object({
  id: z.string(),
  webhook_subscription_id: z.string(),
  event_type: z.string(),
  /** The JSON body POSTed, exactly as signed. */
  payload: z.string(),
  status: z.enum(DELIVERY_STATUSES),
  attempts: z.number().int(),
  next_attempt_at: optionalText,
  last_error: optionalText,
  delivered_at: optionalText,
  created_at: optionalText,
  updated_at: optionalText,
});
export type Delivery = z.infer<typeof DeliverySchema>;

/** What a new subscription is made from. A type, not an interface: it is sent as a JSON body, whose type needs an index signature. */
export type NewSubscription = {
  target_url: string;
  event_types: string;
  secret: string;
  active: boolean;
};

/** A subscription as it is edited: a new secret may be set, though none is ever read back. */
const EditableSubscriptionSchema = SubscriptionSchema.extend({ secret: z.string().optional() });
export type EditableSubscription = z.infer<typeof EditableSubscriptionSchema>;

/** What a change to a subscription may send: its address, its events, whether it is on, and a new secret. */
type SubscriptionChanges = Partial<Pick<EditableSubscription, 'target_url' | 'event_types' | 'active' | 'secret'>>;

const SubscriptionEnvelopeSchema = z.object({ webhook_subscription: SubscriptionSchema });

/**
 * The subscription writes. The secret is write-only: it goes into a new subscription or a change,
 * never into the row read back.
 */
const subscriptionRecords = recordApi<Subscription, NewSubscription, SubscriptionChanges>({
  endpoint: SUBSCRIPTION_ENDPOINT,
  resource: 'webhook_subscription',
  schema: SubscriptionSchema,
});

/** Where a delivery with no timestamp sorts: after every other. */
const NO_TIME = '1970-01-01T00:00:00';
const queuedAt = ({ created_at: created, next_attempt_at: next }: Delivery): number =>
  serverInstant(created ?? next ?? NO_TIME).getTime();
const newestFirst = (a: Delivery, b: Delivery): number => queuedAt(b) - queuedAt(a);

/** The user's subscriptions. */
export function useSubscriptions(): SWRResponse<Subscription[], Error, undefined> {
  return useList(SUBSCRIPTION_ENDPOINT, 'webhook_subscriptions', SubscriptionSchema);
}

/** One subscription, or `null` when it doesn't exist or isn't the user's (the server answers 404 for both). */
export function useSubscription(id: string): SWRResponse<Subscription | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<Subscription | null>(useProtectedKey(subscriptionRecords.path(id)), async () => {
    try {
      return SubscriptionEnvelopeSchema.parse(await client.get(subscriptionRecords.path(id))).webhook_subscription;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/** A subscription's deliveries, newest first, read again every few seconds. */
export function useDeliveries(subscriptionId: string): SWRResponse<Delivery[], Error, undefined> {
  return useList(DELIVERY_ENDPOINT, 'webhook_deliveries', DeliverySchema, {
    params: { webhook_subscription_id: subscriptionId },
    sort: newestFirst,
    swr: { refreshInterval: DELIVERY_REFRESH_MS },
  });
}

const HTTP_UNPROCESSABLE = 422;
/** The start of the server's refusal of a loopback or internal target (its SSRF guard). */
const UNREACHABLE_TARGET = 'target_url points where';

/**
 * Runs a write of a subscription, saying a refused target in plain words: the server answers 422
 * for a loopback name or an internal address, which deliveries may never reach. Any other failure
 * passes as it came.
 */
async function withTargetReason<T>(writing: Promise<T>): Promise<T> {
  try {
    return await writing;
  } catch (error) {
    if (error instanceof ApiError && error.status === HTTP_UNPROCESSABLE && error.detail.startsWith(UNREACHABLE_TARGET)) {
      throw new Error("Deliveries can't go to a loopback or internal address: use a public http(s) URL.", {
        cause: error,
      });
    }
    throw error;
  }
}

/** Subscribes the user; resolves to what the server stored (without the secret). */
export async function createSubscription(client: ZephyrexClient, subscription: NewSubscription): Promise<Subscription> {
  return withTargetReason(subscriptionRecords.create(client, subscription));
}

export interface SubscriptionActions {
  /** `update.save(subscription, changes)`: change it (a new secret too), guarded by it as loaded. */
  update: GuardedSave<EditableSubscription>;
  /** `remove.save(subscription, {})`: unsubscribe, guarded by it as loaded. */
  remove: GuardedSave<Subscription>;
}

/**
 * The writes to subscription `id`. The subscriptions listed take each write through themselves; the
 * subscription shown is read again after a change.
 */
export function useSubscriptionActions(id: string): SubscriptionActions {
  const client = useClient();
  const { mutate: refreshSubscription } = useSubscription(id);
  const update = useCallback(
    async (seen: EditableSubscription, changes: Partial<EditableSubscription>): Promise<void> => {
      await withTargetReason(subscriptionRecords.update(client, seen, changes));
      await refreshSubscription();
    },
    [client, refreshSubscription],
  );
  const remove = useCallback(
    async (seen: Subscription): Promise<void> => {
      await subscriptionRecords.remove(client, seen);
    },
    [client],
  );
  return {
    update: useGuardedSave(update, EditableSubscriptionSchema),
    remove: useGuardedSave(remove, SubscriptionSchema),
  };
}
