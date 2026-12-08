// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/billing', () => {
  it('publishes the spend report, its data, the exact money helpers, and the extension that mounts it', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'COST_SUMMARY_ENDPOINT',
        'CostReport',
        'CostSummarySchema',
        'PERIODS',
        'billingExtension',
        'byPeriodKey',
        'formatUsd',
        'isDecimal',
        'sumAmounts',
        'useCostSummaries',
      ].sort(),
    );
    expect(published.COST_SUMMARY_ENDPOINT).toBe('/v1/cost_summary');
    expect(published.PERIODS).toEqual(['day', 'week', 'month', 'year']);
  });

  it('reads a summary with its cost as the server writes it, and refuses a float', () => {
    const row = {
      id: 'cs-1',
      tenant_id: 'user-ada',
      provider: 'openai',
      ability: 'chat',
      period: 'month',
      period_key: '2026-11',
      total_cost_usd: '1.250000',
      call_count: 3,
    };
    expect(published.CostSummarySchema.parse(row).total_cost_usd).toBe('1.250000');
    expect(published.CostSummarySchema.safeParse({ ...row, total_cost_usd: 1.25 }).success).toBe(false);
  });
});
