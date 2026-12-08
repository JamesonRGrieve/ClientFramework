// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's billing extension: what calls to AI providers have cost, read
// from its read-only cost summaries, with exact decimal sums.
export { billingExtension } from './extension';
export { byPeriodKey, CostReport } from './CostReport';
export {
  COST_SUMMARY_ENDPOINT,
  type CostSummary,
  CostSummarySchema,
  PERIODS,
  type Period,
  useCostSummaries,
} from './billingApi';
export { formatUsd, isDecimal, sumAmounts } from './money';
