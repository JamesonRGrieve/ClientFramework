// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logUnexpected, setErrorReporter } from './apiErrors';
import { createDetachedStreams, detachedStreams, KEEP_FINISHED_MS, KEEPALIVE_MS, type StreamRun } from './detachedStreams';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const KEEPALIVE = ': keepalive\n\n';

/** A run fed by the test: `push` sends a frame, `end` finishes it, `signals` holds the signal it was given. */
function feed(): { run: StreamRun; push: (text: string) => void; end: () => void; signals: AbortSignal[] } {
  const queue: Uint8Array[] = [];
  const signals: AbortSignal[] = [];
  let ended = false;
  let wakeUp: (() => void) | undefined;
  const nudge = (): void => {
    wakeUp?.();
    wakeUp = undefined;
  };
  const more = async (): Promise<void> =>
    new Promise<void>((resolve) => {
      wakeUp = resolve;
    });
  // Each queued frame, waiting for the next, until the test ends it.
  async function* queued(): AsyncGenerator<Uint8Array> {
    const next = queue.shift();
    if (next !== undefined) {
      yield next;
    } else if (ended) {
      return;
    } else {
      await more();
    }
    yield* queued();
  }
  return {
    run: (signal): AsyncGenerator<Uint8Array> => {
      signals.push(signal);
      return queued();
    },
    push: (text): void => {
      queue.push(encoder.encode(text));
      nudge();
    },
    end: (): void => {
      ended = true;
      nudge();
    },
    signals,
  };
}

/** Lets every pending callback and promise run. */
const settle = async (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

async function readAll(stream: ReadableStream<Uint8Array> | null): Promise<string> {
  expect(stream).not.toBeNull();
  return new Response(stream).text();
}

function readerOf(stream: ReadableStream<Uint8Array> | null): ReadableStreamDefaultReader<Uint8Array> {
  if (stream === null) {
    throw new Error('no stream');
  }
  return stream.getReader();
}

async function readOne(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
  const { done, value } = await reader.read();
  return done ? '<end>' : decoder.decode(value);
}

afterEach(() => {
  vi.useRealTimers();
  setErrorReporter(logUnexpected);
});

describe('detached streams', () => {
  it('replays the kept frames from any index, then follows live, without a gap or a repeat', async () => {
    const streams = createDetachedStreams();
    const source = feed();
    const id = streams.begin('chat', source.run);
    expect(id).toMatch(/^[\da-f-]{36}$/u);
    source.push('a');
    source.push('b');
    await settle();
    const fromStart = streams.follow('chat');
    const fromOne = streams.follow('chat', 1);
    const pastEnd = streams.follow('chat', 99);
    const reading = Promise.all([readAll(fromStart), readAll(fromOne), readAll(pastEnd)]);
    source.push('c');
    await settle();
    source.push('d');
    source.push('e');
    source.end();
    expect(await reading).toEqual(['abcde', 'bcde', '']);
    expect(streams.now('chat')).toEqual({ id, done: true, count: 5 });
  });

  it('hands every follower, whenever it joins, exactly the frames from its index on', async () => {
    const streams = createDetachedStreams();
    const source = feed();
    streams.begin('many', source.run);
    const total = 60;
    const followers: Array<{ from: number; text: Promise<string> }> = [];
    // Some join between frames, some at once, some from an index already behind them.
    const step = async (frame: number): Promise<void> => {
      if (frame === total) {
        return;
      }
      source.push(`${frame},`);
      if (frame % 7 === 0) {
        await settle();
      }
      const from = frame % 3 === 0 ? 0 : frame;
      followers.push({ from, text: readAll(streams.follow('many', from)) });
      await step(frame + 1);
    };
    await step(0);
    source.end();
    const all = Array.from({ length: total }, (_, frame) => `${frame},`);
    expect(await Promise.all(followers.map(async ({ text }) => text))).toEqual(
      followers.map(({ from }) => all.slice(from).join('')),
    );
  });

  it('keeps running when a follower hangs up, and a reconnect picks up where it left off', async () => {
    const streams = createDetachedStreams();
    const source = feed();
    streams.begin('chat', source.run);
    source.push('one');
    source.push('two');
    await settle();
    const reader = readerOf(streams.follow('chat'));
    expect(await readOne(reader)).toBe('one');
    const waiting = reader.read();
    await reader.cancel();
    await waiting;
    source.push('three');
    source.end();
    await settle();
    expect(source.signals[0]?.aborted).toBe(false);
    expect(await readAll(streams.follow('chat', 1))).toBe('twothree');
  });

  it('runs one stream per key at a time, and a new one once it has finished', async () => {
    const streams = createDetachedStreams();
    const first = feed();
    const firstId = streams.begin('chat', first.run);
    expect(streams.begin('chat', feed().run)).toBeNull();
    expect(streams.begin('other', feed().run)).not.toBeNull();
    first.end();
    await settle();
    const second = streams.begin('chat', feed().run);
    expect(second).not.toBeNull();
    expect(second).not.toBe(firstId);
    expect(streams.now('chat')).toMatchObject({ id: second, done: false, count: 0 });
  });

  it('stops a run on its own signal, adds the stop frame, and ends its followers', async () => {
    const streams = createDetachedStreams();
    const source = feed();
    streams.begin('chat', source.run, { onStop: encoder.encode('stopped') });
    source.push('partial');
    await settle();
    const reading = readAll(streams.follow('chat'));
    expect(streams.stop('chat')).toBe(true);
    expect(streams.stop('chat')).toBe(false);
    expect(await reading).toBe('partialstopped');
    expect(source.signals[0]?.aborted).toBe(true);
    expect(streams.now('chat')).toMatchObject({ done: true, count: 2 });
    expect(streams.stop('chat')).toBe(false);
    expect(streams.stop('nothing')).toBe(false);
  });

  it('stops a run that never looks at its signal, and asks it to close', async () => {
    const streams = createDetachedStreams();
    const closes = vi.fn();
    const stubborn: StreamRun = () => ({
      [Symbol.asyncIterator]: (): AsyncIterator<Uint8Array> => ({
        next: async (): Promise<IteratorResult<Uint8Array>> =>
          new Promise<IteratorResult<Uint8Array>>(() => {
            // Never settles: the run is stuck upstream.
          }),
        return: async (): Promise<IteratorResult<Uint8Array>> => {
          closes();
          return Promise.resolve({ done: true, value: undefined });
        },
      }),
    });
    streams.begin('chat', stubborn);
    const reading = readAll(streams.follow('chat'));
    streams.stop('chat');
    expect(await reading).toBe('');
    expect(closes).toHaveBeenCalledOnce();
  });

  it('ends a failed run with its error frame, or reports the failure when it has none', async () => {
    const streams = createDetachedStreams();
    const failing: StreamRun = async function* () {
      yield encoder.encode('start');
      await settle();
      throw new Error('upstream down');
    };
    streams.begin('framed', failing, { onError: (error) => encoder.encode(`error:${String(error)}`) });
    expect(await readAll(streams.follow('framed'))).toBe('starterror:Error: upstream down');

    const reported = vi.fn();
    setErrorReporter(reported);
    streams.begin('bare', failing);
    expect(await readAll(streams.follow('bare'))).toBe('start');
    expect(reported).toHaveBeenCalledWith(new Error('upstream down'));
  });

  it('sends a keepalive after every quiet spell, and none while frames come', async () => {
    vi.useFakeTimers();
    const streams = createDetachedStreams();
    const source = feed();
    streams.begin('chat', source.run);
    const reader = readerOf(streams.follow('chat'));
    const first = readOne(reader);
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS - 1);
    source.push('frame');
    expect(await first).toBe('frame');
    const second = readOne(reader);
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS);
    expect(await second).toBe(KEEPALIVE);
    const third = readOne(reader);
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS);
    expect(await third).toBe(KEEPALIVE);
    source.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(await readOne(reader)).toBe('<end>');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps a finished stream for its keep time, then forgets it', async () => {
    let time = 1_000;
    const streams = createDetachedStreams({ clock: () => time });
    const source = feed();
    streams.begin('chat', source.run);
    source.push('kept');
    source.end();
    await settle();
    time += KEEP_FINISHED_MS - 1;
    expect(await readAll(streams.follow('chat'))).toBe('kept');
    time += 1;
    expect(streams.now('chat')).toBeNull();
    expect(streams.follow('chat')).toBeNull();
  });

  it('never expires a running stream', async () => {
    let time = 0;
    const streams = createDetachedStreams({ clock: () => time });
    const source = feed();
    streams.begin('chat', source.run);
    time += KEEP_FINISHED_MS * 10;
    expect(streams.now('chat')).toMatchObject({ done: false });
    source.end();
    await settle();
  });

  it('forgets every stream, stopping the running ones', async () => {
    const streams = createDetachedStreams();
    const source = feed();
    streams.begin('chat', source.run);
    const reading = readAll(streams.follow('chat'));
    streams.forget();
    expect(streams.now('chat')).toBeNull();
    expect(await reading).toBe('');
    expect(source.signals[0]?.aborted).toBe(true);
  });

  it('shares one registry across every importer', async () => {
    const again = await import('./detachedStreams');
    expect(again.detachedStreams).toBe(detachedStreams);
    expect(Reflect.get(globalThis, Symbol.for('zephyrex.lite.detachedStreams'))).toBe(detachedStreams);
  });
});
