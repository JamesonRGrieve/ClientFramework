// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { emailVerificationStore } from './emailVerification.mocks';
import { EmailVerification, TOO_MANY_LINKS } from './EmailVerification';
import { renderEmailVerification } from './testing.mocks';

const SEND = 'Send a verify link';
const UNVERIFIED = 'ada@example.test is not verified yet.';
const VERIFIED = 'ada@example.test is verified.';

describe('EmailVerification', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('sends a link to an address not yet verified, once asked', async () => {
    const store = emailVerificationStore();
    const user = userEvent.setup();
    const view = renderEmailVerification(<EmailVerification />, store);
    expect(await view.findByText(UNVERIFIED)).toBeInTheDocument();
    expect(store.sent).toBe(0);
    await user.click(view.getByRole('button', { name: SEND }));
    expect(await view.findByRole('status')).toHaveTextContent('A verify link is on its way to ada@example.test.');
    expect(store.sent).toBe(1);
    expect(view.queryByRole('button', { name: SEND })).toBeNull();
  });

  it('offers nothing to send for an address verified already', async () => {
    const view = renderEmailVerification(<EmailVerification />, emailVerificationStore({ verified: true }));
    expect(await view.findByText(VERIFIED)).toBeInTheDocument();
    expect(view.queryByRole('button', { name: SEND })).toBeNull();
  });

  it('shows the address verified when it was proved since the page loaded', async () => {
    const store = emailVerificationStore();
    const user = userEvent.setup();
    const view = renderEmailVerification(<EmailVerification />, store);
    await view.findByText(UNVERIFIED);
    store.verified = true;
    await user.click(view.getByRole('button', { name: SEND }));
    expect(await view.findByText(VERIFIED)).toBeInTheDocument();
    expect(store.sent).toBe(0);
  });

  it('says plainly when too many links were sent', async () => {
    const store = emailVerificationStore({ limit: 0 });
    const user = userEvent.setup();
    const view = renderEmailVerification(<EmailVerification />, store);
    await user.click(await view.findByRole('button', { name: SEND }));
    expect(await view.findByRole('alert')).toHaveTextContent(TOO_MANY_LINKS);
    expect(view.getByRole('button', { name: SEND })).toBeEnabled();
  });
});
