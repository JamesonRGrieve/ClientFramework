// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_CLIENT_ID_KEY, LIVE_LABEL_MAX, type LiveDevice, type LiveSyncOptions, useLiveSync } from './useLiveSync';
import { type FakeEventSource, fakeEventSource } from '@/testing/fakeEventSource';
import { type Call, recordingFetch, writesOf } from '@/testing/msw';
import { TestWrapper } from '@/testing/TestWrapper';

const CHANNEL = 'desk';
const DEVICES = '/v1/live/desk/devices';
const PHONE: LiveDevice = { client_id: 'phone-1', label: 'Phone', main: true, connected: true };

let fake: FakeEventSource;
let calls: Call[];

const devicesRead = (): number => calls.filter(({ url }) => new URL(url).pathname === DEVICES).length;

function serve(): void {
  const recording = recordingFetch([
    http.get(`*${DEVICES}`, () => HttpResponse.json({ devices: [PHONE] })),
    http.post('*/v1/live/desk', () => HttpResponse.json({ delivered: 2 })),
  ]);
  calls = recording.calls;
  vi.stubGlobal('fetch', vi.fn(recording.fetch));
}

const join = (options: LiveSyncOptions = {}, channel: string | null = CHANNEL) =>
  renderHook(() => useLiveSync(channel, options), { wrapper: TestWrapper });

describe('useLiveSync', () => {
  beforeEach(() => {
    sessionStorage.clear();
    fake = fakeEventSource();
    vi.stubGlobal('EventSource', fake.EventSource);
    serve();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('joins with this window’s client id and label, and keeps the id across a reload', () => {
    const { result, unmount } = join({ label: 'Laptop' });
    const { clientId } = result.current;
    expect(clientId).toMatch(/^[\da-f]{32}$/);
    expect(sessionStorage.getItem(LIVE_CLIENT_ID_KEY)).toBe(clientId);
    const joined = new URL(fake.latest().url);
    expect(joined.pathname).toBe('/v1/live/desk/events');
    expect(Object.fromEntries(joined.searchParams)).toEqual({ client_id: clientId, label: 'Laptop' });
    expect(fake.latest().withCredentials).toBe(true);
    unmount();

    expect(join().result.current.clientId).toBe(clientId);
  });

  it('sends at most 120 characters of label', () => {
    join({ label: 'x'.repeat(LIVE_LABEL_MAX + 30) });
    expect(new URL(fake.latest().url).searchParams.get('label')).toHaveLength(LIVE_LABEL_MAX);
  });

  it('reads the devices, keeps them current from presence, and hands every other message on', async () => {
    const onMessage = vi.fn();
    const { result } = join({ onMessage });
    await waitFor(() => {
      expect(result.current.devices).toEqual([PHONE]);
    });
    expect(result.current.isMain).toBe(false);

    const me: LiveDevice = { client_id: result.current.clientId, label: null, main: true, connected: true };
    act(() => {
      fake.latest().frame({ type: 'presence', sender: '', data: { devices: [{ ...PHONE, main: false }, me] } });
      fake.latest().frame({ type: 'scroll', sender: 'phone-1', data: { line: 42 } });
    });
    expect(result.current.devices).toEqual([{ ...PHONE, main: false }, me]);
    expect(result.current.isMain).toBe(true);
    expect(onMessage.mock.calls).toEqual([[{ type: 'scroll', sender: 'phone-1', data: { line: 42 } }]]);
    expect(devicesRead()).toBe(1);
  });

  it('reads the devices again on every (re)connect', async () => {
    join();
    await waitFor(() => {
      expect(devicesRead()).toBe(1);
    });
    act(() => fake.latest().open());
    await waitFor(() => {
      expect(devicesRead()).toBe(2);
    });
  });

  it('posts a message with this window’s id, and claims main with a claim message', async () => {
    const { result } = join();
    const { clientId } = result.current;
    await expect(result.current.send('scroll', { line: 7 })).resolves.toBe(2);
    await expect(result.current.claim()).resolves.toBe(2);
    expect(writesOf(calls).map(([method, path, body]) => [method, path, body])).toEqual([
      ['POST', '/v1/live/desk', JSON.stringify({ client_id: clientId, type: 'scroll', data: { line: 7 } })],
      ['POST', '/v1/live/desk', JSON.stringify({ client_id: clientId, type: 'claim', data: {} })],
    ]);
  });

  it('joins nothing for a channel the server would refuse, and says so in development', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = join({}, 'not a channel');
    expect(result.current.status).toBe('off');
    expect(fake.opened).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Live sync channel "not a channel"'));
    await expect(result.current.send('scroll')).rejects.toThrow('no channel');
    expect(devicesRead()).toBe(0);
  });
});
