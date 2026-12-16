// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  type GuardedSave,
  recordApi,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { type Gift, GiftSchema, type GiftStatus, ShopLinkSchema } from './giftsModel';

export const GIFT_ENDPOINT = '/v1/gift';
const SHOP_LINK = '/v1/gifts/shop-link';

/** The signed-in user's own gift ideas. */
export function useGifts(): SWRResponse<Gift[], Error, undefined> {
  return useList(GIFT_ENDPOINT, 'gifts', GiftSchema);
}

/** A search at the shop for `query`, carrying the operator's tag; nothing until there is a query. */
export function useShopLink(query: string | null): SWRResponse<string, Error, undefined> {
  const client = useClient();
  const params = query === null || query.trim() === '' ? null : { q: query.trim() };
  return useTypedSWR<string>(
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

/** The part of `changes` an update may send, with only the fields given. */
function updateOf(changes: Partial<Gift>): GiftUpdate {
  const update: GiftUpdate = {};
  if (changes.title !== undefined) {
    update.title = changes.title;
  }
  if (typeof changes.note === 'string') {
    update.note = changes.note;
  }
  if (changes.for_name !== undefined) {
    update.for_name = changes.for_name;
  }
  if (changes.for_ref !== undefined) {
    update.for_ref = changes.for_ref;
  }
  if (changes.status !== undefined) {
    update.status = changes.status;
  }
  return update;
}

export interface GiftActions {
  /** `edit.save(gift, changes)`: its words, who it is for or where it is, guarded by it as loaded. */
  edit: GuardedSave<Gift>;
  /** `remove.save(gift, {})`: guarded by it as loaded. */
  remove: GuardedSave<Gift>;
}

/**
 * Changing and deleting one gift. A gift changed elsewhere since the page read it is refused, and
 * the refusal is held (`conflict`) for `GuardedConflict` to show beside the gift as it is now.
 */
export function useGiftActions(): GiftActions {
  const client = useClient();
  const edit = useCallback(
    async (seen: Gift, changes: Partial<Gift>): Promise<Gift> => giftRecords.update(client, seen, updateOf(changes)),
    [client],
  );
  const remove = useCallback(async (seen: Gift): Promise<void> => giftRecords.remove(client, seen), [client]);
  return { edit: useGuardedSave(edit, GiftSchema), remove: useGuardedSave(remove, GiftSchema) };
}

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
