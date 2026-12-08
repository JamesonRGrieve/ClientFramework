// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import useSWR, { type SWRResponse } from 'swr';
import { recordApi, useClient, useList, useProtectedKey, type ZephyrexClient } from 'zephyrex';
import { type Gift, GiftSchema, type GiftStatus, ShopLinkSchema } from './giftsModel';

export const GIFT_ENDPOINT = '/v1/gift';
const SHOP_LINK = '/v1/gifts/shop-link';

/** The signed-in user's own gift ideas. */
export function useGifts(): SWRResponse<Gift[], Error> {
  return useList(GIFT_ENDPOINT, 'gifts', GiftSchema);
}

/** A search at the shop for `query`, carrying the operator's tag; nothing until there is a query. */
export function useShopLink(query: string | null): SWRResponse<string, Error> {
  const client = useClient();
  const params = query === null || query.trim() === '' ? null : { q: query.trim() };
  return useSWR<string, Error>(
    useProtectedKey(params === null ? null : SHOP_LINK, params ?? undefined),
    async () => ShopLinkSchema.parse(await client.get(SHOP_LINK, params ?? {})).url,
  );
}

/** A type, not an interface: it is sent as a JSON body, whose type needs an index signature. */
export type NewGift = {
  for_name: string;
  for_ref: string | null;
  title: string;
  url: string | null;
  note: string | null;
};

/** What can change on a gift after it is saved: its words, and who it is for. */
export type GiftChanges = { title?: string; note?: string; for_name?: string; for_ref?: string | null };

/** What an update may send: a change to its words, or a move along (idea, bought, given). */
type GiftUpdate = GiftChanges & { status?: GiftStatus };

const giftRecords = recordApi<Gift, NewGift, GiftUpdate>({ endpoint: GIFT_ENDPOINT, resource: 'gift', schema: GiftSchema });

export const giftsApi = {
  add: async (client: ZephyrexClient, gift: NewGift): Promise<Gift> => giftRecords.create(client, gift),
  /** Moves the gift along (idea, bought, given), guarded by its version. */
  setStatus: async (client: ZephyrexClient, gift: Gift, status: GiftStatus): Promise<Gift> =>
    giftRecords.update(client, gift, { status }),
  /** Changes the gift's title or note, guarded by its version. */
  edit: async (client: ZephyrexClient, gift: Gift, changes: GiftChanges): Promise<Gift> =>
    giftRecords.update(client, gift, changes),
  remove: giftRecords.remove,
};
