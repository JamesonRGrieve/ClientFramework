// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaleWriteError, ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { recordingFetch, writesOf } from 'zephyrex/testing/msw';
import { LEGAL_HOLD_ENDPOINT, legalHoldPath, placeLegalHold, releaseLegalHold } from './legalHoldApi';
import { privacyFixture, privacyHandlers } from './privacy.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });

/** The first row of a fixture that has one. */
function first<T>(rows: readonly T[]): T {
  const [row] = rows;
  if (row === undefined) {
    throw new Error('The fixture has no rows');
  }
  return row;
}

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
    const placed = await placeLegalHold(client, 'u1', 'Subpoena');
    expect(placed).toMatchObject({ user_id: 'u1', held: true, reason: 'Subpoena' });
    expect(await releaseLegalHold(client, placed, 'Closed')).toMatchObject({ held: false, release_reason: 'Closed' });
    expect(writesOf(calls).map(([method, path, body]) => [method, path, body])).toEqual([
      ['POST', '/v1/privacy/legal-hold/u1', JSON.stringify({ reason: 'Subpoena' })],
      ['POST', '/v1/privacy/legal-hold/u1/release', JSON.stringify({ reason: 'Closed' })],
    ]);
  });

  it('releases nothing when the hold changed since it was read, answering with it as it stands', async () => {
    const store = privacyFixture();
    vi.stubGlobal('fetch', vi.fn(recordingFetch(privacyHandlers(store)).fetch));
    const seen = first(store.holds);
    // The hold was replaced (released and placed again) after it was read.
    store.holds = [{ ...seen, reason: 'Subpoena 2026-201', updated_at: '2026-11-05T10:00:00' }, ...store.holds.slice(1)];
    const refusal = releaseLegalHold(client, seen, 'Closed');
    await expect(refusal).rejects.toBeInstanceOf(StaleWriteError);
    await expect(refusal).rejects.toMatchObject({ current: { reason: 'Subpoena 2026-201', held: true } });
    expect(store.holds[0]?.held).toBe(true);
  });
});
