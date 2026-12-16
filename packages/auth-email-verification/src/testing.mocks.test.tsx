// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUser } from 'zephyrex';
import { withSession } from 'zephyrex/testing';
import { emailVerificationStore } from './emailVerification.mocks';
import { renderEmailVerification } from './testing.mocks';

function Verified(): string {
  const { data } = useUser();
  return data === undefined ? 'loading' : `verified ${String(data.email_verified)}`;
}

describe('renderEmailVerification', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the user from a store with the address unverified', async () => {
    const view = renderEmailVerification(<Verified />);
    expect(await view.findByText('verified false')).toBeInTheDocument();
  });

  it('answers from the store it is given', async () => {
    const view = renderEmailVerification(<Verified />, emailVerificationStore({ verified: true }));
    expect(await view.findByText('verified true')).toBeInTheDocument();
  });
});
