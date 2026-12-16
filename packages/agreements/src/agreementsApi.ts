// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { useClient, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { type Agreement, AgreementListSchema, AgreementSchema } from './agreementsModel';

export const AGREEMENTS_ENDPOINT = '/v1/agreements';
const MINE = `${AGREEMENTS_ENDPOINT}/mine`;
const at = (...parts: string[]): string => [AGREEMENTS_ENDPOINT, ...parts.map(encodeURIComponent)].join('/');

/** The agreements the signed-in user is party to. */
export function useAgreements(): SWRResponse<Agreement[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<Agreement[]>(
    useProtectedKey(MINE),
    async () => AgreementListSchema.parse(await client.get(MINE)).agreements,
  );
}

/** Types, not interfaces: they are sent as JSON bodies, whose types need an index signature. */
export type NewAgreement = { title: string; revisit_on: string | null; party_user_ids: string[] };
export type AgreementDetails = { title?: string; revisit_on?: string | null; clear_revisit?: boolean };

const one = async (write: Promise<unknown>): Promise<Agreement> => AgreementSchema.parse(await write);
const many = async (write: Promise<unknown>): Promise<Agreement[]> => AgreementListSchema.parse(await write).agreements;

/**
 * Every action on an agreement names the agreement as the user read it (`seen`): its version goes
 * as If-Match, so a change made meanwhile (a term reworded, someone added) refuses the action with
 * StaleWriteError (412), whose `current` is the agreement as it stands now. The term routes are
 * guarded by the agreement's version too, not the term's. Confirming requires it (428 without).
 */
export const agreementsApi = {
  start: async (client: ZephyrexClient, agreement: NewAgreement): Promise<Agreement> =>
    one(client.post(AGREEMENTS_ENDPOINT, agreement)),
  change: async (client: ZephyrexClient, seen: Agreement, details: AgreementDetails): Promise<Agreement> =>
    one(client.postGuarded(at(seen.id, 'details'), details, seen)),
  remove: async (client: ZephyrexClient, seen: Agreement): Promise<Agreement[]> =>
    many(client.postGuarded(at(seen.id, 'remove'), {}, seen)),
  addParty: async (client: ZephyrexClient, seen: Agreement, userId: string): Promise<Agreement> =>
    one(client.postGuarded(at(seen.id, 'parties'), { user_id: userId }, seen)),
  removeParty: async (client: ZephyrexClient, seen: Agreement, userId: string): Promise<Agreement[]> =>
    many(client.postGuarded(at(seen.id, 'parties', 'remove'), { user_id: userId }, seen)),
  addTerm: async (client: ZephyrexClient, seen: Agreement, kind: string, text: string): Promise<Agreement> =>
    one(client.postGuarded(at(seen.id, 'terms'), { kind, text }, seen)),
  changeTerm: async (
    client: ZephyrexClient,
    seen: Agreement,
    termId: string,
    change: { kind?: string; text?: string },
  ): Promise<Agreement> => one(client.postGuarded(at('terms', termId), change, seen)),
  removeTerm: async (client: ZephyrexClient, seen: Agreement, termId: string): Promise<Agreement> =>
    one(client.postGuarded(at('terms', termId, 'remove'), {}, seen)),
  /** Confirms the agreement as `seen`: refused (412) when its terms changed since. */
  confirm: async (client: ZephyrexClient, seen: Agreement): Promise<Agreement> =>
    one(client.postGuarded(at(seen.id, 'confirm'), {}, seen)),
};
