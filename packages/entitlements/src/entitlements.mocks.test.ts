// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { etagOf } from 'zephyrex';
import { fetchFrom } from 'zephyrex/testing/msw';
import { entitlementsFixture, entitlementsHandlers, FIXTURE_VERSION } from './entitlements.mocks';

const BASE = 'http://localhost:1996';
const SEATS = `${BASE}/v1/entitlement/seats`;

const give = (userId: string): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ user_id: userId }),
});

describe('the mock entitlements server', () => {
  it('answers the plan with its seats given counted from the store', async () => {
    const store = entitlementsFixture();
    const send = fetchFrom(entitlementsHandlers(store));
    await expect((await send(`${BASE}/v1/entitlement`)).json()).resolves.toMatchObject({ plan: 'team', seats_given: 1 });
    await send(SEATS, give('user-kim'));
    await expect((await send(`${BASE}/v1/entitlement`)).json()).resolves.toMatchObject({ seats_given: 2 });
  });

  it('lists the seats and the products for sale in the server’s envelopes', async () => {
    const send = fetchFrom(entitlementsHandlers());
    await expect((await send(SEATS)).json()).resolves.toEqual({ seats: entitlementsFixture().seats });
    await expect((await send(`${BASE}/v1/entitlement/products`)).json()).resolves.toEqual({
      products: entitlementsFixture().products,
    });
  });

  it('refuses a second seat for one account, and one past the plan’s', async () => {
    const send = fetchFrom(entitlementsHandlers());
    expect((await send(SEATS, give('user-sam'))).status).toBe(409);
    await send(SEATS, give('user-kim'));
    await send(SEATS, give('user-lee'));
    expect((await send(SEATS, give('user-max'))).status).toBe(402);
  });

  it('takes a seat back only against its version, and 404s one that is gone', async () => {
    const store = entitlementsFixture();
    const send = fetchFrom(entitlementsHandlers(store));
    const takeBack = (ifMatch: string): RequestInit => ({ method: 'DELETE', headers: { 'If-Match': ifMatch } });
    expect((await send(`${SEATS}/seat-1`, takeBack('"stale"'))).status).toBe(412);
    const current = etagOf({ created_at: FIXTURE_VERSION, updated_at: null });
    expect((await send(`${SEATS}/seat-1`, takeBack(current))).status).toBe(200);
    expect(store.seats).toEqual([]);
    expect((await send(`${SEATS}/seat-1`, takeBack(current))).status).toBe(404);
  });
});
