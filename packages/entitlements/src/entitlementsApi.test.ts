// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, etagOf, PaymentRequiredError, StaleWriteError, ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import { entitlementsFixture, entitlementsHandlers, type EntitlementsStore } from './entitlements.mocks';
import { giveSeat, PRODUCTS_PATH, priceOf, SEATS_PATH, takeBackSeat } from './entitlementsApi';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });

describe('entitlements API', () => {
  let store: EntitlementsStore = entitlementsFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    store = entitlementsFixture();
    const recording = recordingFetch(entitlementsHandlers(store));
    calls = recording.calls;
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the seats and products under the entitlement routes', () => {
    expect(SEATS_PATH).toBe('/v1/entitlement/seats');
    expect(PRODUCTS_PATH).toBe('/v1/entitlement/products');
  });

  it('gives a seat to an account, and takes it back against its version', async () => {
    const seat = await giveSeat(client, 'user-kim');
    expect(seat).toMatchObject({ user_id: 'user-kim' });
    await takeBackSeat(client, seat);
    expect(writesOf(calls)).toEqual([
      ['POST', '/v1/entitlement/seats', JSON.stringify({ user_id: 'user-kim' }), null],
      ['DELETE', `/v1/entitlement/seats/${seat.id}`, undefined, etagOf(seat)],
    ]);
    expect(store.seats.map(({ user_id: userId }) => userId)).toEqual(['user-sam']);
  });

  it('refuses a second seat for one account with the server’s reason', async () => {
    const refusal = giveSeat(client, 'user-sam');
    await expect(refusal).rejects.toBeInstanceOf(ApiError);
    await expect(refusal).rejects.toMatchObject({ status: 409, detail: 'That account already has your seat' });
  });

  it('refuses a seat past the plan’s as the plan’s limit', async () => {
    await giveSeat(client, 'user-kim');
    await giveSeat(client, 'user-lee');
    const refusal = giveSeat(client, 'user-max');
    await expect(refusal).rejects.toBeInstanceOf(PaymentRequiredError);
    await expect(refusal).rejects.toMatchObject({ status: 402, limit: 'seats', allowed: 3 });
  });

  it('refuses to take back a seat that changed since it was loaded', async () => {
    const seat = rowOf(store.seats, 'seat-1');
    store.seats = [{ ...seat, updated_at: '2026-12-02T09:00:00.000001' }];
    await expect(takeBackSeat(client, seat)).rejects.toBeInstanceOf(StaleWriteError);
    expect(store.seats).toHaveLength(1);
  });

  it('prices a product in its currency', () => {
    expect(priceOf({ amount: '19.00', currency: 'USD' }, 'en-US')).toBe('$19.00');
  });
});
