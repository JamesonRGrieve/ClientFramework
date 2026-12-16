// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { ApiError, ENTITLEMENT_PATH, useClient, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

/** The seats the signed-in user's plan shares with other accounts. */
export const SEATS_PATH = `${ENTITLEMENT_PATH}/seats`;
/** What the server answers a caller with no seats to read (a plain member, on servers that gate them). */
const HTTP_FORBIDDEN = 403;
/** What is sold once: plans, and units of things. Public. */
export const PRODUCTS_PATH = `${ENTITLEMENT_PATH}/products`;

/** A seat given: who has it, and its version (taking it back names that in If-Match). */
export const SeatSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});
export type Seat = z.infer<typeof SeatSchema>;

/** A product, as the server lists it: the plan it grants (null sells units), its price and features. */
export const ProductSchema = z.object({
  id: z.string(),
  plan: z.string().nullable(),
  amount: z.string(),
  currency: z.string(),
  description: z.string(),
  features: z.array(z.string()),
  max_quantity: z.number().int().optional(),
  needs_subject: z.boolean().optional(),
});
export type PlanProduct = z.infer<typeof ProductSchema>;

/** The seats the user gives, oldest first. */
export function useSeats({ enabled = true }: { enabled?: boolean } = {}): SWRResponse<Seat[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<Seat[]>(useProtectedKey(enabled ? SEATS_PATH : null), async () => {
    try {
      return z.object({ seats: z.array(SeatSchema) }).parse(await client.get(SEATS_PATH)).seats;
    } catch (error) {
      // Nothing of theirs to read: the empty state, not a problem to retry.
      if (error instanceof ApiError && error.status === HTTP_FORBIDDEN) {
        return [];
      }
      throw error;
    }
  });
}

/** The products for sale. */
export function useProducts(): SWRResponse<PlanProduct[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<PlanProduct[]>(
    useProtectedKey(PRODUCTS_PATH),
    async () => z.object({ products: z.array(ProductSchema) }).parse(await client.get(PRODUCTS_PATH)).products,
  );
}

/** Shares the plan with the account `userId`; the server refuses a second seat for it, or one past the plan's. */
export async function giveSeat(client: ZephyrexClient, userId: string): Promise<Seat> {
  return SeatSchema.parse(await client.post(SEATS_PATH, { user_id: userId }));
}

/** Takes back `seat`, guarded by its version as loaded. */
export async function takeBackSeat(client: ZephyrexClient, seat: Seat): Promise<void> {
  await client.delete(`${SEATS_PATH}/${encodeURIComponent(seat.id)}`, seat);
}

/** A price for display: `amount` in `currency`, e.g. "$19.00". */
export function priceOf(product: Pick<PlanProduct, 'amount' | 'currency'>, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: product.currency }).format(Number(product.amount));
}
