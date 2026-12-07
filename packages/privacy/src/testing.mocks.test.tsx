// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { useLegalHold } from './legalHoldApi';
import { privacyFixture } from './privacy.mocks';
import { renderPrivacy } from './testing.mocks';

function HoldState({ userId }: { userId: string }): string {
  const { data } = useLegalHold(userId);
  return data === undefined ? 'loading' : `${data.user_id} ${data.held ? 'held' : 'free'}`;
}

describe('renderPrivacy', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the legal-hold routes from the fixture', async () => {
    const view = renderPrivacy(<HoldState userId='held-user' />);
    expect(await view.findByText('held-user held')).toBeInTheDocument();
  });

  it('answers from the store it is given', async () => {
    const view = renderPrivacy(<HoldState userId='held-user' />, { ...privacyFixture(), holds: [] });
    expect(await view.findByText('held-user free')).toBeInTheDocument();
  });
});
