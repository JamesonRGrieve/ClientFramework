// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import type { JsonBody } from './client';
import { useClient, useRead } from './hooks';
import { type EventStreamStatus, useEventStream } from './useEventStream';
import { devWarning } from '@/lib/log';

const LIVE_PATH = '/v1/live';
/** What the server takes as a channel or a client id. */
const LIVE_NAME = /^[A-Za-z0-9_-]{1,64}$/;
/** The longest device label the server keeps. */
export const LIVE_LABEL_MAX = 120;
/** Where this window keeps its client id, so a reload rejoins as the same device. */
export const LIVE_CLIENT_ID_KEY = 'zx_live_client_id';
const PRESENCE = 'presence';
const CLAIM = 'claim';
const CLIENT_ID_BYTES = 16;
const HEX = 16;

export const LiveDeviceSchema = z.object({
  client_id: z.string(),
  label: z.string().nullable().optional(),
  /** The device in control: one per channel. */
  main: z.boolean(),
  connected: z.boolean(),
});
export type LiveDevice = z.infer<typeof LiveDeviceSchema>;

const DeviceListSchema = z.object({ devices: z.array(LiveDeviceSchema) });
/** A live sync frame: `sender` is the posting client id, empty for the server's `presence`. */
const LiveFrameSchema = z.object({ type: z.string(), sender: z.string(), data: z.unknown() });
export type LiveMessage = z.infer<typeof LiveFrameSchema>;
const PostedSchema = z.object({ delivered: z.number().int() });

export interface LiveSyncOptions {
  /** How this device shows in the device list, at most 120 characters. */
  label?: string;
  /** Each message another device (or this one) posts; the server's presence updates `devices` instead. */
  onMessage?: (message: LiveMessage) => void;
  /** False to join nothing. Default true. */
  enabled?: boolean;
}

export interface LiveSync {
  status: EventStreamStatus;
  /** This window's id on the channel, kept across reloads. */
  clientId: string;
  /** The user's devices on the channel, kept current by presence; undefined until first read. */
  devices: LiveDevice[] | undefined;
  /** Whether this window is the channel's main device. */
  isMain: boolean;
  /**
   * Posts `{type, data}` to every device on the channel; resolves to how many it reached. The server
   * refuses a window that hasn't joined (409) and data over 64 KiB (413). `presence` is the server's.
   */
  send: (type: string, data?: JsonBody) => Promise<number>;
  /** Makes this window the main device. */
  claim: () => Promise<number>;
}

function newClientId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CLIENT_ID_BYTES));
  return Array.from(bytes, (byte) => byte.toString(HEX).padStart(2, '0')).join('');
}

/**
 * This window's client id: kept in sessionStorage, so a reload rejoins as the same device (and
 * stays main) while two windows of one browser are two devices. One id shared by two windows would
 * have each stream replace the other's, over and over.
 */
function windowClientId(): string {
  try {
    const kept = sessionStorage.getItem(LIVE_CLIENT_ID_KEY);
    if (kept !== null && LIVE_NAME.test(kept)) {
      return kept;
    }
    const made = newClientId();
    sessionStorage.setItem(LIVE_CLIENT_ID_KEY, made);
    return made;
  } catch {
    // No storage (a locked-down browser): an id for this page's life.
    return newClientId();
  }
}

/**
 * Keeps this window in step with the user's other windows and devices on `channel` (the server's
 * live_sync extension): joins `GET /v1/live/{channel}/events` with this window's client id, hands
 * each posted message to `onMessage`, and keeps the device list (`/devices`) current from the
 * server's presence frames. On every (re)connect the list is read again, as nothing missed is
 * replayed; the main device survives a reconnect.
 */
export function useLiveSync(channel: string | null, { label, onMessage, enabled = true }: LiveSyncOptions = {}): LiveSync {
  const client = useClient();
  const [clientId] = useState(() => (typeof window === 'undefined' ? '' : windowClientId()));
  const named = channel !== null && LIVE_NAME.test(channel);
  useEffect(() => {
    if (channel !== null && !named) {
      devWarning(`Live sync channel "${channel}" is not 1 to 64 letters, digits, _ or -: nothing is joined.`);
    }
  }, [channel, named]);
  const base = named && clientId !== '' ? `${LIVE_PATH}/${channel}` : null;

  const devices = useRead(
    base === null ? null : `${base}/devices`,
    async (reader, path) => DeviceListSchema.parse(await reader.get(path)).devices,
    { enabled },
  );
  const { mutate: setDevices } = devices;

  const handle = useCallback(
    ({ data }: { data: unknown }): undefined => {
      const message = LiveFrameSchema.safeParse(data);
      if (!message.success) {
        return;
      }
      if (message.data.type === PRESENCE) {
        const present = DeviceListSchema.safeParse(message.data.data);
        if (present.success) {
          void setDevices(present.data.devices, { revalidate: false });
        }
        return;
      }
      onMessage?.(message.data);
    },
    [onMessage, setDevices],
  );
  const reconnected = useCallback(() => void setDevices(), [setDevices]);

  const params = { client_id: clientId, ...(label === undefined ? {} : { label: label.slice(0, LIVE_LABEL_MAX) }) };
  const status = useEventStream(base === null ? null : `${base}/events`, handle, {
    params,
    onReconnect: reconnected,
    enabled,
  });

  const send = useCallback(
    async (type: string, data: JsonBody = {}): Promise<number> => {
      if (base === null) {
        throw new Error('Live sync has no channel to post to');
      }
      return PostedSchema.parse(await client.post(base, { client_id: clientId, type, data })).delivered;
    },
    [base, client, clientId],
  );
  const claim = useCallback(async () => send(CLAIM), [send]);

  const isMain = devices.data?.some((device) => device.client_id === clientId && device.main) ?? false;
  return { status, clientId, devices: devices.data, isMain, send, claim };
}
