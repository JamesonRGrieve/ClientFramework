// SPDX-License-Identifier: AGPL-3.0-or-later
// An EventSource stand-in for stream tests: install it with `vi.stubGlobal('EventSource', fake.EventSource)`.

import type { JsonBody } from '../lib/zephyrex/client';

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;

/** One stream the code under test opened, driven by the test as the server would. */
export interface FakeStream extends EventTarget {
  readonly url: string;
  readonly withCredentials: boolean;
  readyState: number;
  close: () => void;
  /** The server accepted it: `open` fires, as on every (re)connect. */
  open: () => void;
  /** One data frame: `data` as a line of JSON, under `event` ('message' when the server names none). */
  frame: (data: JsonBody, event?: string) => void;
  /** A frame whose data isn't JSON. */
  raw: (data: string, event?: string) => void;
  /** The connection dropped, or the server ended it: the browser opens it again by itself. */
  drop: () => void;
  /** The server answered an error status (a 404, a 429): the browser gives up on it. */
  refuse: () => void;
}

export interface FakeEventSource {
  /** The class to put in place of `EventSource`. */
  EventSource: {
    new (url: string, init?: EventSourceInit): FakeStream;
    readonly CONNECTING: number;
    readonly OPEN: number;
    readonly CLOSED: number;
  };
  /** Every stream opened, in order. A comment frame (`: keepalive`) never reaches a listener, so it has no method. */
  opened: FakeStream[];
  /** The stream opened last; throws when none was. */
  latest: () => FakeStream;
}

/** A fresh EventSource stand-in, with no stream opened yet. */
export function fakeEventSource(): FakeEventSource {
  const opened: FakeStream[] = [];
  class Stream extends EventTarget implements FakeStream {
    static readonly CONNECTING = CONNECTING;
    static readonly OPEN = OPEN;
    static readonly CLOSED = CLOSED;
    readyState = CONNECTING;
    readonly withCredentials: boolean;
    constructor(
      readonly url: string,
      init?: EventSourceInit,
    ) {
      super();
      this.withCredentials = init?.withCredentials ?? false;
      opened.push(this);
    }
    close(): void {
      this.readyState = CLOSED;
    }
    open(): void {
      this.readyState = OPEN;
      this.dispatchEvent(new Event('open'));
    }
    frame(data: JsonBody, event = 'message'): void {
      this.raw(JSON.stringify(data), event);
    }
    raw(data: string, event = 'message'): void {
      this.dispatchEvent(new MessageEvent(event, { data }));
    }
    drop(): void {
      this.readyState = CONNECTING;
      this.dispatchEvent(new Event('error'));
    }
    refuse(): void {
      this.readyState = CLOSED;
      this.dispatchEvent(new Event('error'));
    }
  }
  const latest = (): FakeStream => {
    const stream = opened.at(-1);
    if (stream === undefined) {
      throw new Error('No stream was opened');
    }
    return stream;
  };
  return { EventSource: Stream, opened, latest };
}
