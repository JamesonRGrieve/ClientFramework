// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import { privacyFixture, privacyHandlers } from './privacy.mocks';

const BASE = 'http://localhost:1996';
const HOLDS = `${BASE}/v1/privacy/legal-hold`;
const ROOT = 'root';

const post = (reason: string): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ reason }),
});

describe('the mock legal-hold server', () => {
  it('answers a held user’s hold, and an unheld one for anyone never held', async () => {
    const send = fetchFrom(privacyHandlers());
    await expect((await send(`${HOLDS}/held-user`)).json()).resolves.toMatchObject({ held: true, placed_by_user_id: ROOT });
    await expect((await send(`${HOLDS}/someone`)).json()).resolves.toEqual({ user_id: 'someone', held: false });
  });

  it('places a hold and releases it, keeping both in the store', async () => {
    const store = privacyFixture();
    const send = fetchFrom(privacyHandlers(store));
    expect((await send(`${HOLDS}/someone`, post('Audit'))).status).toBe(200);
    expect((await send(`${HOLDS}/someone/release`, post('Done'))).status).toBe(200);
    expect(store.holds.find((hold) => hold.user_id === 'someone')).toMatchObject({ held: false, release_reason: 'Done' });
  });

  it('refuses as the server does: no reason, a second hold, releasing none', async () => {
    const send = fetchFrom(privacyHandlers());
    expect((await send(`${HOLDS}/someone`, post(' '))).status).toBe(422);
    expect((await send(`${HOLDS}/held-user`, post('Again'))).status).toBe(409);
    expect((await send(`${HOLDS}/released-user/release`, post('Again'))).status).toBe(404);
  });
});
