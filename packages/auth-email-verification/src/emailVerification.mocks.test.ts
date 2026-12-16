// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { emailVerificationHandlers, emailVerificationStore, FIXTURE_USER } from './emailVerification.mocks';

const HTTP_TOO_MANY_REQUESTS = 429;
const base = testConfig.server.baseUrl;

describe('the email verification mock server', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers the user with whether their address is verified', async () => {
    const answer = async (verified: boolean): Promise<unknown> =>
      (await fetchFrom(emailVerificationHandlers(emailVerificationStore({ verified })))(`${base}/v1/user`)).json();
    expect(await answer(false)).toEqual({ user: { ...FIXTURE_USER, email_verified: false, email_verified_at: null } });
    expect(await answer(true)).toMatchObject({ user: { email_verified: true } });
  });

  it('sends up to the limit, then refuses with a wait the client never retries within', async () => {
    const store = emailVerificationStore({ limit: 1 });
    const send = async (): Promise<Response> =>
      fetchFrom(emailVerificationHandlers(store))(`${base}/v1/auth/email-verification/send`, { method: 'POST' });
    expect(await (await send()).json()).toEqual({ status: 'sent' });
    const refused = await send();
    expect(refused.status).toBe(HTTP_TOO_MANY_REQUESTS);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(store.sent).toBe(1);
  });

  it('sends nothing to an address verified already', async () => {
    const store = emailVerificationStore({ verified: true });
    const sent = await fetchFrom(emailVerificationHandlers(store))(`${base}/v1/auth/email-verification/send`, {
      method: 'POST',
    });
    expect(await sent.json()).toEqual({ status: 'already_verified' });
    expect(store.sent).toBe(0);
  });
});
