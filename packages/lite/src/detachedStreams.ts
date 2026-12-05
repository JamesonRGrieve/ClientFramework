// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Detached streams: a long answer (an AI turn) run on the server on its own, its frames kept in
 * order, so the request that started it and the one that reads it are separate. A follower reads
 * the frames from any index (0 on reconnecting, so it gets the whole answer), then follows live;
 * one that hangs up changes nothing. `stop` is the only thing that interrupts the run. A finished
 * stream is kept for a while, so a late reconnect still finds it. One stream at a time per key.
 *
 * In-process only, for a lite app's single Node server: the shape of rpg-ai's
 * `server/extensions/ai_chat/Turns.py` without its Valkey path.
 */
import { randomUUID } from 'node:crypto';
import { reportUnexpected, type Thrown } from './apiErrors';

/** How long a finished stream's frames stay for a reconnect. */
export const KEEP_FINISHED_MS = 900_000;
/** How long a follower waits in silence before it is sent a keepalive. */
export const KEEPALIVE_MS = 10_000;
/** An event-stream comment: proxies and the browser keep the connection, and readers ignore it. */
const KEEPALIVE = new TextEncoder().encode(': keepalive\n\n');

/** The run behind a stream. It gets the stream's own signal, never a request's, aborted only by `stop`. */
export type StreamRun = (signal: AbortSignal) => AsyncIterable<Uint8Array>;

/** Where a stream is: its id, whether it has finished, and how many frames it has kept. */
export interface StreamNow {
  id: string;
  done: boolean;
  count: number;
}

export interface BeginOptions {
  /** A last frame when the stream is stopped. */
  onStop?: Uint8Array;
  /** A last frame when the run fails; without it the failure is reported and the stream just ends. */
  onError?: (error: Thrown) => Uint8Array;
}

export interface DetachedStreams {
  /** The new stream's id, its run started; null while another stream of the key is running. */
  begin: (key: string, run: StreamRun, options?: BeginOptions) => string | null;
  /** The key's frames from `from` on, then each as it comes, a keepalive in every quiet spell; null when it has none. */
  follow: (key: string, from?: number) => ReadableStream<Uint8Array> | null;
  /** Aborts the key's running stream; false when none runs. */
  stop: (key: string) => boolean;
  /** The key's stream, running or finished (until it expires), or null. */
  now: (key: string) => StreamNow | null;
  /** Stops and drops every stream (tests). */
  forget: () => void;
}

export interface DetachedStreamOptions {
  keepFinishedMs?: number;
  keepaliveMs?: number;
  /** The time, in milliseconds (Date.now by default). */
  clock?: () => number;
}

interface Entry {
  id: string;
  frames: Uint8Array[];
  done: boolean;
  finishedAt: number;
  controller: AbortController;
  /** Followers waiting for the next frame or the end. */
  waiters: Set<() => void>;
}

type Woken = 'changed' | 'quiet' | 'cancelled';

function wake(entry: Entry): void {
  const waiters = [...entry.waiters];
  entry.waiters.clear();
  for (const waiter of waiters) {
    waiter();
  }
}

function add(entry: Entry, frame: Uint8Array): void {
  entry.frames.push(frame);
  wake(entry);
}

/** Marks the stream finished at `at`, and tells its followers. */
function finish(entry: Entry, at: number): void {
  entry.done = true;
  entry.finishedAt = at;
  wake(entry);
}

/** The run's frames into `entry` until it ends or the signal aborts it, whether the run listens to the signal or not. */
async function drain(entry: Entry, iterator: AsyncIterator<Uint8Array>, aborted: Promise<'aborted'>): Promise<void> {
  const next = iterator.next();
  // A step still pending when the stream is stopped may fail later; that is not a fault.
  void next.catch(() => undefined);
  const step = await Promise.race([next, aborted]);
  if (step === 'aborted' || step.done === true) {
    return;
  }
  add(entry, step.value);
  await drain(entry, iterator, aborted);
}

/** A registry of detached streams. Most apps use the shared `detachedStreams`; a test may make its own. */
export function createDetachedStreams({
  keepFinishedMs = KEEP_FINISHED_MS,
  keepaliveMs = KEEPALIVE_MS,
  clock = Date.now,
}: DetachedStreamOptions = {}): DetachedStreams {
  const entries = new Map<string, Entry>();

  const sweep = (): void => {
    const at = clock();
    for (const [key, entry] of entries) {
      if (entry.done && at - entry.finishedAt >= keepFinishedMs) {
        entries.delete(key);
      }
    }
  };

  const current = (key: string): Entry | undefined => {
    sweep();
    return entries.get(key);
  };

  const run = async (entry: Entry, body: StreamRun, { onStop, onError }: BeginOptions): Promise<void> => {
    const { signal } = entry.controller;
    const aborted = new Promise<'aborted'>((resolve) => {
      signal.addEventListener('abort', () => resolve('aborted'), { once: true });
    });
    let iterator: AsyncIterator<Uint8Array> | undefined;
    try {
      iterator = body(signal)[Symbol.asyncIterator]();
      await drain(entry, iterator, aborted);
    } catch (error) {
      if (!signal.aborted) {
        if (onError === undefined) {
          reportUnexpected(error);
        } else {
          add(entry, onError(error));
        }
      }
    } finally {
      if (signal.aborted) {
        // The run's own cleanup (closing its upstream) is asked for, never waited on.
        void iterator?.return?.().catch(() => undefined);
        if (onStop !== undefined) {
          add(entry, onStop);
        }
      }
      finish(entry, clock());
    }
  };

  const begin = (key: string, body: StreamRun, options: BeginOptions = {}): string | null => {
    const running = current(key);
    if (running !== undefined && !running.done) {
      return null;
    }
    const entry: Entry = {
      id: randomUUID(),
      frames: [],
      done: false,
      finishedAt: 0,
      controller: new AbortController(),
      waiters: new Set(),
    };
    entries.set(key, entry);
    void run(entry, body, options);
    return entry.id;
  };

  const follow = (key: string, from = 0): ReadableStream<Uint8Array> | null => {
    const entry = current(key);
    if (entry === undefined) {
      return null;
    }
    let index = Number.isFinite(from) ? Math.max(0, Math.trunc(from)) : 0;
    let hangUp: (() => void) | undefined;
    // Everything kept past `index`, then the end if it has come: true when there was something to send.
    const serve = (controller: ReadableStreamDefaultController<Uint8Array>): boolean => {
      const sent = index < entry.frames.length;
      for (const frame of entry.frames.slice(index)) {
        controller.enqueue(frame);
      }
      index = Math.max(index, entry.frames.length);
      if (entry.done) {
        controller.close();
        return true;
      }
      return sent;
    };
    // The next frame or the end, a quiet spell, or the follower hanging up, whichever comes first.
    const quiet = async (): Promise<Woken> => {
      const { promise: woken, resolve: settle } = Promise.withResolvers<Woken>();
      const changed = (): void => settle('changed');
      entry.waiters.add(changed);
      const timer = setTimeout(() => settle('quiet'), keepaliveMs);
      hangUp = (): void => settle('cancelled');
      const result = await woken;
      clearTimeout(timer);
      entry.waiters.delete(changed);
      return result;
    };
    // Each pull sends something (frames, the end, or a keepalive) unless the follower hung up: a pull
    // that sent nothing would leave the reader waiting for good.
    const send = async (controller: ReadableStreamDefaultController<Uint8Array>): Promise<void> => {
      if (serve(controller)) {
        return;
      }
      const woken = await quiet();
      hangUp = undefined;
      if (woken === 'quiet') {
        controller.enqueue(KEEPALIVE);
      } else if (woken === 'changed') {
        await send(controller);
      }
    };
    return new ReadableStream<Uint8Array>({
      pull: send,
      // A follower hanging up stops only its own reading, never the run.
      cancel(): void {
        hangUp?.();
      },
    });
  };

  const stop = (key: string): boolean => {
    const entry = current(key);
    if (entry === undefined || entry.done || entry.controller.signal.aborted) {
      return false;
    }
    entry.controller.abort();
    return true;
  };

  const now = (key: string): StreamNow | null => {
    const entry = current(key);
    return entry === undefined ? null : { id: entry.id, done: entry.done, count: entry.frames.length };
  };

  const forget = (): void => {
    // Each run ends on its abort and then closes its followers.
    for (const entry of entries.values()) {
      entry.controller.abort();
    }
    entries.clear();
  };

  return { begin, follow, stop, now, forget };
}

const SHARED = Symbol.for('zephyrex.lite.detachedStreams');
/** Where the shared registry lives: on the global, so every route bundle that imports this module sees one. */
const holder = globalThis as typeof globalThis & { [SHARED]?: DetachedStreams };

const shared = holder[SHARED] ?? createDetachedStreams();
holder[SHARED] = shared;

/** The app's one registry of detached streams, shared by every route that begins, follows or stops one. */
export const detachedStreams: DetachedStreams = shared;
