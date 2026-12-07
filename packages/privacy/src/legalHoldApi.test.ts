// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { recordingFetch, writesOf } from 'zephyrex/testing/msw';
import { LEGAL_HOLD_ENDPOINT, legalHoldPath, placeLegalHold, releaseLegalHold } from './legalHoldApi';
import { privacyFixture, privacyHandlers } from './privacy.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });

describe('legal hold API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names a user’s hold under the privacy routes, the id escaped', () => {
    expect(LEGAL_HOLD_ENDPOINT).toBe('/v1/privacy/legal-hold');
    expect(legalHoldPath('a b/c')).toBe('/v1/privacy/legal-hold/a%20b%2Fc');
  });

  it('places and releases a hold with its reason, and reads back the server’s view', async () => {
    const { fetch: answer, calls } = recordingFetch(privacyHandlers(privacyFixture()));
    vi.stubGlobal('fetch', vi.fn(answer));
    expect(await placeLegalHold(client, 'u1', 'Subpoena')).toMatchObject({ user_id: 'u1', held: true, reason: 'Subpoena' });
    expect(await releaseLegalHold(client, 'u1', 'Closed')).toMatchObject({ held: false, release_reason: 'Closed' });
    expect(writesOf(calls).map(([method, path, body]) => [method, path, body])).toEqual([
      ['POST', '/v1/privacy/legal-hold/u1', JSON.stringify({ reason: 'Subpoena' })],
      ['POST', '/v1/privacy/legal-hold/u1/release', JSON.stringify({ reason: 'Closed' })],
    ]);
  });
});
