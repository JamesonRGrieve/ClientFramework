// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { billingFixture, costSummariesFixture, FIXTURE_TEAM } from './billing.mocks';
import { byPeriodKey, CostReport } from './CostReport';
import { renderBilling } from './testing.mocks';

const NOVEMBER = '2026-11';

describe('byPeriodKey', () => {
  it('keeps each bucket together, in the order the rows came', () => {
    const rows = costSummariesFixture().filter((row) => row.period === 'month');
    expect(byPeriodKey(rows).map((bucket) => [bucket.periodKey, bucket.rows.length])).toEqual([
      [NOVEMBER, 4],
      ['2026-10', 1],
    ]);
  });
});

describe('CostReport', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('shows each month newest first, whose spend it was, and an exact total', async () => {
    const view = renderBilling(<CostReport />);
    const november = await view.findByRole('region', { name: NOVEMBER });
    // The app's notices are a region too: only the period buckets are compared.
    const buckets = view
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-label'))
      .filter((label) => label?.startsWith('2026-') === true);
    expect(buckets).toEqual([NOVEMBER, '2026-10']);
    expect(await within(november).findByText(FIXTURE_TEAM.name)).toBeInTheDocument();
    expect(within(november).getAllByText('You')).toHaveLength(2);
    expect(within(november).getByText('$0.000125')).toBeInTheDocument();
    const total = within(november).getByRole('rowheader', { name: 'Total' }).closest('tr');
    expect(total).toHaveTextContent('3,521');
    expect(total).toHaveTextContent('$13.750125');
    expect(view.queryByText('team-elsewhere')).toBeNull();
  });

  it('asks for another period with the operator the server reads', async () => {
    const user = userEvent.setup();
    const view = renderBilling(<CostReport />);
    await view.findByRole('region', { name: NOVEMBER });
    await user.click(view.getByRole('radio', { name: 'Day' }));
    expect(await view.findByRole('region', { name: '2026-11-30' })).toBeInTheDocument();
    expect(view.getByRole('radio', { name: 'Day' })).toHaveAttribute('aria-checked', 'true');
    const asked = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : String(input)))
      .filter((url) => url.pathname.endsWith('/v1/cost_summary'));
    expect(asked.map((url) => url.searchParams.get('period__eq'))).toEqual(['month', 'day']);
    expect(asked.every((url) => !url.searchParams.has('period'))).toBe(true);
    // One tenant in the bucket, so no column says whose it was.
    expect(view.queryByRole('columnheader', { name: 'Whose' })).toBeNull();
  });

  it('shows an empty report, not an error, to a member who administers nothing', async () => {
    const view = renderBilling(<CostReport />, { ...billingFixture(), tenants: [] });
    expect(await view.findByText('No spend recorded for you or the teams you administer.')).toBeInTheDocument();
    expect(view.queryByRole('alert')).toBeNull();
  });
});
