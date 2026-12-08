// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useState } from 'react';
import { useTeams, useUser } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { chipGroup } from 'zephyrex/hooks/chipKeys';
import { ChoiceChip } from 'zephyrex/ui/choice-chip';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { type CostSummary, PERIODS, type Period, useCostSummaries } from './billingApi';
import { formatUsd, sumAmounts } from './money';

// The label columns the Total row spans: provider and ability, and whose spend it was when shown.
const LABEL_COLUMNS = 2;

const PERIOD_WORDS: Record<Period, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' };

/** The rows of each bucket, newest bucket first (the rows arrive sorted that way). */
export function byPeriodKey(rows: readonly CostSummary[]): { periodKey: string; rows: CostSummary[] }[] {
  const buckets = new Map<string, CostSummary[]>();
  for (const row of rows) {
    buckets.set(row.period_key, [...(buckets.get(row.period_key) ?? []), row]);
  }
  return [...buckets.entries()].map(([periodKey, bucket]) => ({ periodKey, rows: bucket }));
}

/** Whose spend a tenant id is: "You" for the user's own, a team's name, or the id itself. */
function useTenantName(): (tenantId: string) => string {
  const { data: user } = useUser();
  const { data: teams = [] } = useTeams();
  return (tenantId) => (tenantId === user?.id ? 'You' : (teams.find((team) => team.id === tenantId)?.name ?? tenantId));
}

function Bucket({
  periodKey,
  rows,
  showTenant,
}: {
  periodKey: string;
  rows: CostSummary[];
  showTenant: boolean;
}): ReactElement {
  const tenantName = useTenantName();
  const calls = rows.reduce((total, row) => total + row.call_count, 0);
  return (
    <section aria-label={periodKey} className='grid gap-2'>
      <h3 className='text-sm font-medium'>{periodKey}</h3>
      <table className='w-full text-sm'>
        <thead className='text-left text-muted-foreground'>
          <tr>
            {showTenant && <th scope='col'>Whose</th>}
            <th scope='col'>Provider</th>
            <th scope='col'>Ability</th>
            <th scope='col' className='text-right'>
              Calls
            </th>
            <th scope='col' className='text-right'>
              Cost
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {showTenant && <td>{tenantName(row.tenant_id)}</td>}
              <td>{row.provider}</td>
              <td>{row.ability}</td>
              <td className='text-right tabular-nums'>{row.call_count.toLocaleString()}</td>
              <td className='text-right tabular-nums'>{formatUsd(row.total_cost_usd)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className='font-medium'>
          <tr>
            <th scope='row' colSpan={showTenant ? LABEL_COLUMNS + 1 : LABEL_COLUMNS} className='text-left'>
              Total
            </th>
            <td className='text-right tabular-nums'>{calls.toLocaleString()}</td>
            <td className='text-right tabular-nums'>{formatUsd(sumAmounts(rows.map((row) => row.total_cost_usd)))}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/**
 * What calls to AI providers have cost, a day, week, month or year at a time: the user's own spend
 * and that of the teams they administer. Read-only; the server rolls the figures up.
 */
export function CostReport({ initialPeriod = 'month' }: { initialPeriod?: Period }): ReactElement {
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const { data: rows, error, mutate } = useCostSummaries(period);
  const buckets = byPeriodKey(rows ?? []);
  const showTenant = new Set((rows ?? []).map((row) => row.tenant_id)).size > 1;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Spend</CardTitle>
        <CardDescription>What calls to AI providers cost: yours, and the teams you administer.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        <div ref={chipGroup} role='radiogroup' aria-label='Period' className='flex flex-wrap gap-2'>
          {PERIODS.map((choice) => (
            <ChoiceChip key={choice} checked={choice === period} onClick={() => setPeriod(choice)}>
              {PERIOD_WORDS[choice]}
            </ChoiceChip>
          ))}
        </div>
        {error === undefined ? (
          buckets.length === 0 ? (
            <ListStatus loading={rows === undefined} label='Loading the spend'>
              No spend recorded for you or the teams you administer.
            </ListStatus>
          ) : (
            buckets.map((bucket) => <Bucket key={bucket.periodKey} {...bucket} showTenant={showTenant} />)
          )
        ) : (
          <LoadProblem what='the spend' error={error} onRetry={mutate} />
        )}
      </CardContent>
    </Card>
  );
}
