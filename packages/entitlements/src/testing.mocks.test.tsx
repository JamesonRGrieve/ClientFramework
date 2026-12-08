// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { useSeats } from './entitlementsApi';
import { entitlementsFixture } from './entitlements.mocks';
import { renderEntitlements } from './testing.mocks';

function SeatCount(): string {
  const { data } = useSeats();
  return data === undefined ? 'loading' : `${String(data.length)} seats`;
}

describe('renderEntitlements', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the entitlement routes from the fixture', async () => {
    const view = renderEntitlements(<SeatCount />);
    expect(await view.findByText('1 seats')).toBeInTheDocument();
  });

  it('answers from the store it is given', async () => {
    const view = renderEntitlements(<SeatCount />, { ...entitlementsFixture(), seats: [] });
    expect(await view.findByText('0 seats')).toBeInTheDocument();
  });
});
