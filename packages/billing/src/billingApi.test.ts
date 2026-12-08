// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loaded, withSession } from 'zephyrex/testing';
import { type Call, recordingFetch } from 'zephyrex/testing/msw';
import { billingFixture, billingHandlers, FIXTURE_TEAM, FIXTURE_USER } from './billing.mocks';
import { COST_SUMMARY_ENDPOINT, useCostSummaries } from './billingApi';

describe('cost summary API', () => {
  let calls: Call[] = [];
  let signOut: () => void = () => undefined;

  const start = (store = billingFixture()): void => {
    const recording = recordingFetch(billingHandlers(store));
    calls = recording.calls;
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
  };

  /** The cost summary lists asked for, as their query strings. */
  const asked = (): URLSearchParams[] =>
    calls
      .map(({ url }) => new URL(url))
      .filter((url) => url.pathname === COST_SUMMARY_ENDPOINT)
      .map((url) => url.searchParams);

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('reads the period with the operator the server filters by, newest bucket first', async () => {
    start();
    const rows = await loaded(() => useCostSummaries('month'));
    expect(rows.map(({ id }) => id)).toEqual(['cs-2', 'cs-1', 'cs-3', 'cs-4']);
    expect(asked().map((query) => query.get('period__eq'))).toEqual(['month']);
    expect(asked().some((query) => query.has('period'))).toBe(false);
  });

  it('narrows to one tenant when asked', async () => {
    start();
    const rows = await loaded(() => useCostSummaries('month', { tenantId: FIXTURE_TEAM.id }));
    expect(rows.map(({ tenant_id: tenant }) => tenant)).toEqual([FIXTURE_TEAM.id]);
    expect(asked()[0]?.get('tenant_id')).toBe(FIXTURE_TEAM.id);
  });

  it('reads an empty list for a member with nothing in scope', async () => {
    start({ ...billingFixture(), tenants: [] });
    expect(await loaded(() => useCostSummaries('day'))).toEqual([]);
  });

  it('keeps each cost as the text the server wrote', async () => {
    start();
    const rows = await loaded(() => useCostSummaries('month', { tenantId: FIXTURE_USER.id }));
    expect(rows.map(({ total_cost_usd: cost }) => cost)).toEqual(['0.000125', '1.250000', '0.9']);
  });
});
