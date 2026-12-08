// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import { z } from 'zod';
import { billingFixture, billingHandlers } from './billing.mocks';

const BASE = 'http://localhost:1996';
const SUMMARIES = `${BASE}/v1/cost_summary`;

const ListSchema = z.object({ cost_summaries: z.array(z.object({ id: z.string() })) });

const idsOf = async (answer: Response): Promise<string[]> =>
  ListSchema.parse(await answer.json()).cost_summaries.map(({ id }) => id);

describe('the mock cost summary server', () => {
  it('shows only the caller’s tenants, filtering a period only with an operator', async () => {
    const send = fetchFrom(billingHandlers());
    expect(await idsOf(await send(SUMMARIES))).toEqual(['cs-1', 'cs-2', 'cs-3', 'cs-4', 'cs-5']);
    expect(await idsOf(await send(`${SUMMARIES}?period__eq=day`))).toEqual(['cs-5']);
    expect(await idsOf(await send(`${SUMMARIES}?period__in=day,week`))).toEqual(['cs-5']);
    expect(await idsOf(await send(`${SUMMARIES}?period=day`))).toHaveLength(5);
    expect(await idsOf(await send(`${SUMMARIES}?tenant_id=team-lab&period_key=2026-11`))).toEqual(['cs-3']);
  });

  it('gives a plain member an empty list', async () => {
    const send = fetchFrom(billingHandlers({ ...billingFixture(), tenants: [] }));
    expect(await idsOf(await send(SUMMARIES))).toEqual([]);
  });

  it('answers one summary in scope, 404s one outside it, and refuses every write', async () => {
    const send = fetchFrom(billingHandlers());
    expect((await send(`${SUMMARIES}/cs-1`)).status).toBe(200);
    expect((await send(`${SUMMARIES}/cs-6`)).status).toBe(404);
    expect((await send(SUMMARIES, { method: 'POST', body: '{}' })).status).toBe(405);
    expect((await send(`${SUMMARIES}/cs-1`, { method: 'PUT', body: '{}' })).status).toBe(405);
    expect((await send(`${SUMMARIES}/cs-1`, { method: 'DELETE' })).status).toBe(405);
  });
});
