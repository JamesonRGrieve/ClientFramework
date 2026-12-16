// SPDX-License-Identifier: AGPL-3.0-or-later
import { AuthApiError } from '@zephyrex/auth/lib/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { TEST_AUTH_SERVER as SERVER, testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { emailVerificationHandlers, emailVerificationStore, type EmailVerificationStore } from './emailVerification.mocks';
import { EMAIL_VERIFICATION_ENDPOINT, redeemVerification, sendVerification } from './verificationApi';

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;

const serve = (store: EmailVerificationStore): ZephyrexClient => {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(emailVerificationHandlers(store))));
  return new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
};

const answer = (status: number, body: object): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn(async () => Promise.resolve(new Response(JSON.stringify(body), { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('sendVerification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a link to an address not yet verified', async () => {
    const store = emailVerificationStore();
    expect(await sendVerification(serve(store))).toBe('sent');
    expect(store.sent).toBe(1);
  });

  it('sends nothing to an address verified already', async () => {
    const store = emailVerificationStore({ verified: true });
    expect(await sendVerification(serve(store))).toBe('already_verified');
    expect(store.sent).toBe(0);
  });
});

describe('redeemVerification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('spends the token and answers the address it proved', async () => {
    const fetchMock = answer(HTTP_OK, { verified: true, email: 'ada@example.test' });
    expect(await redeemVerification(SERVER, 'link-1')).toEqual({ verified: true, email: 'ada@example.test' });
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER}${EMAIL_VERIFICATION_ENDPOINT}/redeem`,
      expect.objectContaining({ method: 'POST', body: '{"token":"link-1"}' }),
    );
  });

  it('fails with the server’s status for a link it refuses', async () => {
    answer(HTTP_UNAUTHORIZED, { detail: 'Invalid or expired verify link' });
    const refused = redeemVerification(SERVER, 'spent');
    await expect(refused).rejects.toBeInstanceOf(AuthApiError);
    await expect(refused).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
  });
});
