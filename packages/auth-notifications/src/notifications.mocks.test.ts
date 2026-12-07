// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { etagOf } from 'zephyrex';
import { fetchFrom } from 'zephyrex/testing/msw';
import { FIXTURE_VERSION, notificationsFixture, notificationsHandlers } from './notifications.mocks';

const BASE = 'http://localhost:1996';
const AS_LOADED = etagOf({ created_at: FIXTURE_VERSION, updated_at: null });

const mark = (ifMatch: string): RequestInit => ({
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', 'If-Match': ifMatch },
  body: '{}',
});

describe('the mock notification server', () => {
  it('lists the deliveries and the notifications in the server’s envelopes', async () => {
    const send = fetchFrom(notificationsHandlers());
    const fixture = notificationsFixture();
    await expect((await send(`${BASE}/v1/user-notifications`)).json()).resolves.toEqual({
      user_notifications: fixture.deliveries,
    });
    await expect((await send(`${BASE}/v1/notifications`)).json()).resolves.toEqual({
      notifications: fixture.notifications,
    });
  });

  it('marks a delivery read or acknowledged against its version, and gives it a new one', async () => {
    const store = notificationsFixture();
    const send = fetchFrom(notificationsHandlers(store));
    await expect((await send(`${BASE}/v1/user-notifications/d1/read`, mark(AS_LOADED))).json()).resolves.toEqual({
      id: 'd1',
      read: true,
    });
    const read = store.deliveries.find((row) => row.id === 'd1');
    expect(read).toMatchObject({ read: true, acknowledged: false });
    expect(read?.updated_at).not.toBeNull();
    expect((await send(`${BASE}/v1/user-notifications/d2/acknowledge`, mark(AS_LOADED))).status).toBe(200);
    expect(store.deliveries.find((row) => row.id === 'd2')?.acknowledged).toBe(true);
  });

  it('refuses a stale mark with the delivery as it is, and 404s an unknown one', async () => {
    const send = fetchFrom(notificationsHandlers());
    const stale = await send(`${BASE}/v1/user-notifications/d1/read`, mark('"stale"'));
    expect(stale.status).toBe(412);
    await expect(stale.json()).resolves.toMatchObject({ current: { id: 'd1', read: false } });
    expect((await send(`${BASE}/v1/user-notifications/gone/read`, mark(AS_LOADED))).status).toBe(404);
  });
});
