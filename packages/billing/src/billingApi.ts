// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import { useList } from 'zephyrex';
import { z } from 'zod';
import { isDecimal } from './money';

/** The server's read-only cost roll-up: GET, LIST and SEARCH, never a write. */
export const COST_SUMMARY_ENDPOINT = '/v1/cost_summary';

export const PERIODS = ['day', 'week', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];

/** One bucket of spend: a tenant's calls to one provider's ability in one period. */
export const CostSummarySchema = z.object({
  id: z.string(),
  /** A team's id, or a user's own id for their personal spend. */
  tenant_id: z.string(),
  provider: z.string(),
  /** 'unknown' when the call was not labelled. */
  ability: z.string(),
  period: z.enum(PERIODS),
  /** The bucket, e.g. '2026-04-30' for a day or '2026-04' for a month. */
  period_key: z.string(),
  /** A Decimal, as the server writes it: read as text and summed exactly, never as a float. */
  total_cost_usd: z.string().refine(isDecimal, 'a decimal amount'),
  call_count: z.number().int(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
});
export type CostSummary = z.infer<typeof CostSummarySchema>;

/** Newest bucket first; within one, by provider, then ability. */
const newestFirst = (a: CostSummary, b: CostSummary): number =>
  b.period_key.localeCompare(a.period_key) || a.provider.localeCompare(b.provider) || a.ability.localeCompare(b.ability);

/**
 * The spend the signed-in user may read in `period` buckets: their own and that of the teams they
 * administer (everyone's for the server's own accounts). A plain team member gets an empty list.
 * The period is filtered with `period__eq`, which every server version reads; a plain `period=` filters
 * only on servers from ca701ab2.
 */
export function useCostSummaries(
  period: Period,
  { tenantId }: { tenantId?: string } = {},
): SWRResponse<CostSummary[], Error, undefined> {
  return useList(COST_SUMMARY_ENDPOINT, 'cost_summaries', CostSummarySchema, {
    params: { period__eq: period, ...(tenantId === undefined ? {} : { tenant_id: tenantId }) },
    sort: newestFirst,
  });
}
