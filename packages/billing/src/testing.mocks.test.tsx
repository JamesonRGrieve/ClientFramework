// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { billingFixture } from './billing.mocks';
import { useCostSummaries } from './billingApi';
import { renderBilling } from './testing.mocks';

function MonthCount(): string {
  const { data } = useCostSummaries('month');
  return data === undefined ? 'loading' : `${String(data.length)} buckets`;
}

describe('renderBilling', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the cost summary routes from the fixture', async () => {
    const view = renderBilling(<MonthCount />);
    expect(await view.findByText('4 buckets')).toBeInTheDocument();
  });

  it('answers from the store it is given', async () => {
    const view = renderBilling(<MonthCount />, { ...billingFixture(), tenants: [] });
    expect(await view.findByText('0 buckets')).toBeInTheDocument();
  });
});
