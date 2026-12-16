// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import { type SWRResponse, useSWRConfig } from 'swr';
import { ApiError, useClient, useProtectedKey, useTypedSWR } from 'zephyrex';
import { z } from 'zod';
import {
  type Rota,
  type RotaNight,
  RotaSchema,
  ScheduleSchema,
  type ScheduledNight,
  type Swap,
  SwapSchema,
} from './rotaModel';

export const ROTA_ENDPOINT = '/v1/rota';
export const ROTA_NIGHT_ENDPOINT = '/v1/rota_night';
const ROTAS = '/v1/rotas';

const RotaListSchema = z.object({ rotas: z.array(RotaSchema) });
const SwapListSchema = z.object({ swaps: z.array(SwapSchema) });
const CreatedRotaSchema = z.object({ rota: z.object({ id: z.string() }) });

const rotaPath = (rotaId: string): string => `${ROTAS}/${encodeURIComponent(rotaId)}`;
const HTTP_CONFLICT = 409;

/** An answer refused because the night is no longer the asker's (server e7f57867). */
export const SWAP_CHANGED_HANDS = 'This night has changed hands since the swap was asked.';
/** An answer refused because the swap was answered already. */
export const SWAP_ANSWERED = 'That swap has already been answered.';

/** The rotas the signed-in user keeps, and those they have a night in. */
export function useMyRotas(): SWRResponse<Rota[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<Rota[]>(
    useProtectedKey(`${ROTAS}/mine`),
    async () => RotaListSchema.parse(await client.get(`${ROTAS}/mine`)).rotas,
  );
}

/** Whom each of `days` nights from `start` (YYYY-MM-DD) is with, swaps applied. */
export function useSchedule(rotaId: string, start: string, days: number): SWRResponse<ScheduledNight[], Error, undefined> {
  const client = useClient();
  const path = `${rotaPath(rotaId)}/schedule`;
  const params = { start, days: String(days) };
  return useTypedSWR<ScheduledNight[]>(
    useProtectedKey(path, params),
    async () => ScheduleSchema.parse(await client.get(path, params)).nights,
  );
}

/** The rota's swaps, asked and answered. */
export function useSwaps(rotaId: string): SWRResponse<Swap[], Error, undefined> {
  const client = useClient();
  const path = `${rotaPath(rotaId)}/swaps`;
  return useTypedSWR<Swap[]>(useProtectedKey(path), async () => SwapListSchema.parse(await client.get(path)).swaps);
}

export interface RotaActions {
  /** Starts a rota of `cycle_days` nights from `starts_on`; resolves to its id. */
  create: (rota: { name: string; cycle_days: number; starts_on: string }) => Promise<string>;
  /** The owner gives the cycle's night `index` to `userId`, or leaves it open (null). */
  setNight: (rota: Rota, index: number, userId: string | null) => Promise<void>;
  /**
   * The owner gives the night `seen`, as it was read, to `userId`, or leaves it open (null),
   * guarded by its version: a night changed since rejects with StaleWriteError (412).
   */
  changeNight: (rota: Rota, seen: RotaNight, userId: string | null) => Promise<void>;
  /** Asks to hand `night` to `toUserId`: your own night to them, or theirs to you. */
  askSwap: (rota: Rota, night: string, toUserId: string) => Promise<void>;
  /** The other of the two accepts or declines a swap. */
  answerSwap: (rota: Rota, swap: Swap, accept: boolean) => Promise<void>;
}

/** The writes to the user's rotas, each refreshing what it changes. */
export function useRotaActions(): RotaActions {
  const client = useClient();
  const { cache, mutate } = useSWRConfig();
  const refreshRotas = useCallback(async (): Promise<void> => {
    await mutate(client.url(`${ROTAS}/mine`));
  }, [client, mutate]);
  // The rotas, and every schedule and swap list of this one, whichever window is showing.
  const refreshRota = useCallback(
    async (rotaId: string): Promise<void> => {
      const prefix = client.url(rotaPath(rotaId));
      const shown = [...cache.keys()].filter((key) => key.startsWith(prefix));
      await Promise.all([
        refreshRotas(),
        ...shown.map(async (key): Promise<void> => {
          await mutate(key);
        }),
      ]);
    },
    [cache, client, mutate, refreshRotas],
  );
  const create = useCallback(
    async (rota: { name: string; cycle_days: number; starts_on: string }): Promise<string> => {
      const made = CreatedRotaSchema.parse(await client.post(ROTA_ENDPOINT, { rota }));
      await refreshRotas();
      return made.rota.id;
    },
    [client, refreshRotas],
  );
  const changeNight = useCallback(
    async (rota: Rota, seen: RotaNight, userId: string | null): Promise<void> => {
      const nightPath = `${ROTA_NIGHT_ENDPOINT}/${encodeURIComponent(seen.id)}`;
      if (userId === null) {
        await client.delete(nightPath, seen);
      } else if (userId !== seen.user_id) {
        await client.put(nightPath, { rota_night: { user_id: userId } }, seen);
      }
      await refreshRota(rota.id);
    },
    [client, refreshRota],
  );
  const setNight = useCallback(
    async (rota: Rota, index: number, userId: string | null): Promise<void> => {
      const current = rota.nights.find((night) => night.day_index === index);
      if (current !== undefined) {
        await changeNight(rota, current, userId);
        return;
      }
      if (userId !== null) {
        await client.post(ROTA_NIGHT_ENDPOINT, { rota_night: { rota_id: rota.id, day_index: index, user_id: userId } });
      }
      await refreshRota(rota.id);
    },
    [changeNight, client, refreshRota],
  );
  const askSwap = useCallback(
    async (rota: Rota, night: string, toUserId: string): Promise<void> => {
      await client.post(`${rotaPath(rota.id)}/swaps`, { night, to_user_id: toUserId });
      await refreshRota(rota.id);
    },
    [client, refreshRota],
  );
  const answerSwap = useCallback(
    async (rota: Rota, swap: Swap, accept: boolean): Promise<void> => {
      try {
        await client.post(`${ROTAS}/swaps/${encodeURIComponent(swap.id)}/answer`, { accept });
      } catch (error) {
        if (!(error instanceof ApiError && error.status === HTTP_CONFLICT)) {
          throw error;
        }
        // 409: answered already, or (server e7f57867) the night is no longer the asker's. A swap
        // still pending says which; either way the rota shows as it stands now.
        const swaps = SwapListSchema.parse(await client.get(`${rotaPath(rota.id)}/swaps`)).swaps;
        await refreshRota(rota.id);
        const pending = swaps.find((candidate) => candidate.id === swap.id)?.status === 'pending';
        throw new Error(pending ? SWAP_CHANGED_HANDS : SWAP_ANSWERED, { cause: error });
      }
      await refreshRota(rota.id);
    },
    [client, refreshRota],
  );
  return { create, setNight, changeNight, askSwap, answerSwap };
}
