// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { JsonValue } from './client';
import { useClient, useMayAsk } from './hooks';
import { devWarning } from '@/lib/log';

/** The wait after a refused stream; each refusal in a row doubles it, up to STREAM_RETRY_MAX_MS. */
export const STREAM_RETRY_MS = 1000;
export const STREAM_RETRY_MAX_MS = 60_000;

/**
 * Where a stream stands: `off` with no path, signed out, disabled or without EventSource (on the
 * server); `connecting` until it opens, and while the browser opens a dropped one again; `live`
 * while open; `retrying` while it waits out a refusal; `ended` once the stream is gone for good.
 */
export type EventStreamStatus = 'off' | 'connecting' | 'live' | 'retrying' | 'ended';

/** One data frame: its event name ('message' when the server named none) and its JSON. */
export interface EventFrame {
  event: string;
  data: JsonValue;
}

/** What `onRefused` answers: open the stream again after a wait, or stop for good. */
export type RefusalVerdict = 'retry' | 'end';

export interface EventStreamOptions {
  /** The stream's query string. */
  params?: Record<string, string>;
  /** Named events to hand on besides unnamed ones, such as `['vtt', 'revoked']`. */
  events?: readonly string[];
  /**
   * Called on every open, the first included. The server keeps no Last-Event-ID, so nothing sent
   * while the stream was closed is replayed: re-read state over REST here.
   */
  onReconnect?: () => void;
  /**
   * The server refused the stream: an error status, which EventSource doesn't say (a 429 over the
   * stream limit, a 404 once the record is gone). 'retry' (the default) opens it again after a wait;
   * 'end' stops for good. Check over REST whether the record is still there to tell them apart.
   */
  onRefused?: () => Promise<RefusalVerdict> | RefusalVerdict;
  /** False to open nothing. Default true. */
  enabled?: boolean;
}

/** Hands each frame on; answering 'end' closes the stream for good (a final frame such as `revoked`). */
export type FrameHandler = (frame: EventFrame) => 'end' | undefined;

const MESSAGE_EVENT = 'message';
const EVENT_SEPARATOR = '\n';
const FRAME_END = 'end';
const FrameJsonSchema = z.json();

/** The wait before the `attempt`-th retry in a row (0 first). */
const retryDelay = (attempt: number): number => Math.min(STREAM_RETRY_MS * 2 ** attempt, STREAM_RETRY_MAX_MS);

interface StreamHandlers {
  frame: FrameHandler;
  reconnect: () => void;
  refused: () => Promise<RefusalVerdict>;
  show: (status: EventStreamStatus) => void;
}

/** One stream kept open at one URL until stopped, as useEventStream describes. */
class StreamFollower {
  private stopped = false;
  private source: EventSource | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempt = 0;

  constructor(
    private readonly url: string,
    private readonly events: readonly string[],
    private readonly on: StreamHandlers,
  ) {}

  stop(): void {
    this.stopped = true;
    this.source?.close();
    clearTimeout(this.timer);
  }

  readonly open = (): void => {
    if (this.stopped) {
      return;
    }
    const stream = new EventSource(this.url, { withCredentials: true });
    this.source = stream;
    stream.addEventListener('open', () => {
      this.attempt = 0;
      this.show('live');
      this.on.reconnect();
    });
    for (const event of this.events) {
      stream.addEventListener(event, (message) => this.hand(event, message));
    }
    stream.addEventListener('error', () => {
      if (stream.readyState === EventSource.CLOSED) {
        this.source = null;
        void this.refused();
      } else {
        this.show('connecting');
      }
    });
  };

  private show(status: EventStreamStatus): void {
    if (!this.stopped) {
      this.on.show(status);
    }
  }

  private end(): void {
    this.show('ended');
    this.stop();
  }

  private hand(event: string, message: Event): void {
    if (this.stopped || !(message instanceof MessageEvent) || typeof message.data !== 'string') {
      return;
    }
    let data: JsonValue;
    try {
      data = FrameJsonSchema.parse(JSON.parse(message.data));
    } catch {
      devWarning(`A ${event} frame on ${this.url} was not JSON, and was skipped.`);
      return;
    }
    if (this.on.frame({ event, data }) === FRAME_END) {
      this.end();
    }
  }

  private async refused(): Promise<void> {
    const verdict = await this.on.refused().catch((): RefusalVerdict => 'retry');
    if (this.stopped) {
      return;
    }
    if (verdict === 'end') {
      this.end();
      return;
    }
    this.show('retrying');
    this.timer = setTimeout(this.open, retryDelay(this.attempt));
    this.attempt += 1;
  }
}

/**
 * Follows a server-sent event stream at `path` with the browser's EventSource and the session
 * cookie, handing each data frame's JSON to `onFrame`. Comment frames (`: connected`,
 * `: keepalive`) never reach it, and a frame that isn't JSON is skipped with a development warning.
 *
 * - A dropped stream, or one the server ended (a slow client's), is opened again by the browser
 *   itself; `onReconnect` runs on each open, so the caller re-reads what it may have missed.
 * - A refused stream (an error status) waits, 1 s doubling to 60 s, and opens again, unless
 *   `onRefused` answers 'end'.
 * - Signed out, nothing is opened, as with every read a session protects.
 */
export function useEventStream(
  path: string | null,
  onFrame: FrameHandler,
  { params, events = [], onReconnect, onRefused, enabled = true }: EventStreamOptions = {},
): EventStreamStatus {
  const client = useClient();
  const mayAsk = useMayAsk();
  const supported = typeof EventSource !== 'undefined';
  const url = supported && mayAsk && enabled && path !== null ? client.url(path, params) : null;
  const eventNames = [MESSAGE_EVENT, ...events.filter((name) => name !== MESSAGE_EVENT)].join(EVENT_SEPARATOR);

  const frameRef = useRef(onFrame);
  const reconnectRef = useRef(onReconnect);
  const refusedRef = useRef(onRefused);
  useEffect(() => {
    frameRef.current = onFrame;
    reconnectRef.current = onReconnect;
    refusedRef.current = onRefused;
  }, [onFrame, onReconnect, onRefused]);

  // Each status is the stream's at one URL, so a new URL reads as connecting without a reset.
  const [state, setState] = useState<{ url: string | null; status: EventStreamStatus }>({ url: null, status: 'off' });

  useEffect(() => {
    if (url === null) {
      return undefined;
    }
    const follower = new StreamFollower(url, eventNames.split(EVENT_SEPARATOR), {
      frame: (frame): 'end' | undefined => frameRef.current(frame),
      reconnect: (): void => reconnectRef.current?.(),
      refused: async (): Promise<RefusalVerdict> => (await refusedRef.current?.()) ?? 'retry',
      show: (status): void => setState({ url, status }),
    });
    follower.open();
    return (): void => follower.stop();
  }, [url, eventNames]);

  if (url === null) {
    return 'off';
  }
  return state.url === url ? state.status : 'connecting';
}
