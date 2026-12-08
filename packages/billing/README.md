# @zephyrex/billing

What calls to AI providers have cost in a Zephyrex app, a day, week, month or year at a time. It is
the client half of the Zephyrex server's `billing` extension, and reads only its read-only cost
summaries: each user sees their own spend and that of the teams they administer (the server's own
accounts see everyone's), and a plain team member gets an empty report.

## Install

```bash
pnpm add @zephyrex/billing
```

Peer dependencies: `zephyrex`, `react`, `swr` and `zod`.

## Use

```typescript
import { billingExtension } from '@zephyrex/billing';

const config: ZephyrexConfig = {
  extensions: [billingExtension],
};
```

It adds the **Spend** section to the account page.

## Money

Costs are decimals on the server and text on the wire (`"0.000125"`). The package never reads
them as floats: `sumAmounts` adds them exactly, and `formatUsd` shows every place the server gave
(at least cents) in the reader's locale.

## Exports

- Extension and section: `billingExtension`, `CostReport`, `byPeriodKey`.
- Data: `useCostSummaries`, `CostSummarySchema`, the types `CostSummary` and `Period`, `PERIODS`, `COST_SUMMARY_ENDPOINT`.
- Money: `sumAmounts`, `formatUsd`, `isDecimal`.
