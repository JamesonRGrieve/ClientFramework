// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { useClient, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';
import {
  CategorySchema,
  type Midpoint,
  MidpointSchema,
  type Mode,
  type Place,
  type PlaceCategory,
  PlaceSchema,
} from './mapsModel';

export const MAPS_ENDPOINT = '/v1/maps';
const CATEGORIES = `${MAPS_ENDPOINT}/categories`;
const MIDPOINT = `${MAPS_ENDPOINT}/midpoint`;
const NEARBY = `${MAPS_ENDPOINT}/nearby`;

/** The kinds of place the server finds nearby. */
export function usePlaceCategories(): SWRResponse<PlaceCategory[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<PlaceCategory[]>(
    useProtectedKey(CATEGORIES),
    async () => z.object({ categories: z.array(CategorySchema) }).parse(await client.get(CATEGORIES)).categories,
  );
}

export interface MidpointRequest {
  locations: string[];
  mode: Mode;
  /** A kind of place to find there; none for only the point. */
  category: string | null;
}

/** The point halfway between `locations`, each one's way there, and places of `category` around it. */
export async function findMidpoint(client: ZephyrexClient, request: MidpointRequest): Promise<Midpoint> {
  return MidpointSchema.parse(
    await client.post(MIDPOINT, { locations: request.locations, mode: request.mode, category: request.category }),
  );
}

/** Places of `category` around `point`, nearest first; nothing until both are given. A search the
 * public map servers take a while over, so it is its own request, after the midpoint. */
export function useNearby(
  point: { lat: number; lon: number } | null,
  category: string | null,
): SWRResponse<Place[], Error, undefined> {
  const client = useClient();
  const params =
    point === null || category === null ? null : { near: `${String(point.lat)},${String(point.lon)}`, category };
  return useTypedSWR<Place[]>(
    useProtectedKey(params === null ? null : NEARBY, params ?? undefined),
    async () => z.object({ places: z.array(PlaceSchema) }).parse(await client.get(NEARBY, params ?? {})).places,
  );
}
