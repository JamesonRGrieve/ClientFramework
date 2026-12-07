// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, etagOf, type Notification as InboxNotification } from 'zephyrex';
import { TestWrapper, withSession } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import {
  FIXTURE_VERSION,
  notificationsFixture,
  notificationsHandlers,
  type NotificationsStore,
} from './notifications.mocks';
import { USER_NOTIFICATIONS_ENDPOINT, useAcknowledgeNotification } from './notificationsApi';

const AS_LOADED = { created_at: FIXTURE_VERSION, updated_at: null };
const ACKNOWLEDGE_D2 = '/v1/user-notifications/d2/acknowledge';

/** The inbox entry for delivery `id`, as the user loaded it. */
const loadedEntry = (id: string): InboxNotification => ({
  id,
  notificationId: `n-${id}`,
  title: 'Backup finished',
  content: 'Last night’s backup finished without errors.',
  referenceType: null,
  referenceId: null,
  createdAt: FIXTURE_VERSION,
  read: true,
  acknowledged: false,
  delivery: AS_LOADED,
});

describe('notifications API', () => {
  let store: NotificationsStore = notificationsFixture();
  let calls: Call[] = [];
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
    store = notificationsFixture();
    const recording = recordingFetch(notificationsHandlers(store));
    calls = recording.calls;
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('acknowledges under the user’s deliveries', () => {
    expect(USER_NOTIFICATIONS_ENDPOINT).toBe('/v1/user-notifications');
  });

  it('acknowledges a delivery against its version as loaded', async () => {
    const { result } = renderHook(() => useAcknowledgeNotification(), { wrapper: TestWrapper });
    await result.current(loadedEntry('d2'));
    expect(writesOf(calls)).toEqual([['PATCH', ACKNOWLEDGE_D2, '{}', etagOf(AS_LOADED)]]);
    expect(rowOf(store.deliveries, 'd2').acknowledged).toBe(true);
  });

  it('acknowledges a delivery that changed first against its current version', async () => {
    const changed = { ...rowOf(store.deliveries, 'd2'), updated_at: '2026-12-02T09:00:00.000001' };
    store.deliveries = store.deliveries.map((row) => (row.id === 'd2' ? changed : row));
    const { result } = renderHook(() => useAcknowledgeNotification(), { wrapper: TestWrapper });
    await result.current(loadedEntry('d2'));
    expect(writesOf(calls).map(([method, path, , ifMatch]) => [method, path, ifMatch])).toEqual([
      ['PATCH', ACKNOWLEDGE_D2, etagOf(AS_LOADED)],
      ['PATCH', ACKNOWLEDGE_D2, etagOf(changed)],
    ]);
    expect(rowOf(store.deliveries, 'd2').acknowledged).toBe(true);
  });

  it('leaves a delivery acknowledged elsewhere as it is', async () => {
    const elsewhere = { ...rowOf(store.deliveries, 'd2'), acknowledged: true, updated_at: '2026-12-02T09:00:00.000001' };
    store.deliveries = store.deliveries.map((row) => (row.id === 'd2' ? elsewhere : row));
    const { result } = renderHook(() => useAcknowledgeNotification(), { wrapper: TestWrapper });
    await result.current(loadedEntry('d2'));
    expect(writesOf(calls)).toHaveLength(1);
  });

  it('passes any other refusal on as the server’s error', async () => {
    const { result } = renderHook(() => useAcknowledgeNotification(), { wrapper: TestWrapper });
    const refusal = result.current(loadedEntry('gone'));
    await expect(refusal).rejects.toBeInstanceOf(ApiError);
    await expect(refusal).rejects.toMatchObject({ status: 404 });
  });
});
