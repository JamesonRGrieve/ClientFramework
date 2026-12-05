// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server.js';
import { describe, expect, it } from 'vitest';
import { ApiError } from './apiErrors';
import { createDetachedStreams, type StreamRun } from './detachedStreams';
import type { Owner } from './records';
import type { RouteHandler } from './routes';
import { STATUS } from './status';
import { streamRoutes } from './streamRoutes';

const encoder = new TextEncoder();
const ACCEPTED = 202;

/** A run that sends `text` and then waits, until it is released or stopped. */
function held(text: string): { run: StreamRun; release: () => void } {
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  async function* run(signal: AbortSignal): AsyncGenerator<Uint8Array> {
    yield encoder.encode(text);
    const aborted = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve());
    });
    await Promise.race([released, aborted]);
  }
  return { run, release: () => release() };
}

/** A route set over its own registry, its owner named by the `x-owner` header. */
function routes(): { routes: ReturnType<typeof streamRoutes>; runs: Map<string, ReturnType<typeof held>> } {
  const runs = new Map<string, ReturnType<typeof held>>();
  const owner = (request: NextRequest): Owner => {
    const id = request.headers.get('x-owner');
    if (id === null) {
      throw new ApiError(STATUS.UNAUTHORIZED, 'Not authenticated');
    }
    return { id };
  };
  const built = streamRoutes({
    name: 'Turn',
    owner,
    key: (params) => params.id,
    start: async (request, user, params) => {
      const { prompt } = (await request.json()) as { prompt: string };
      const run = held(`${user.id}:${params.id}:${prompt}`);
      runs.set(`${user.id}/${params.id}`, run);
      return run.run;
    },
    endings: { onStop: encoder.encode('[stopped]') },
    streams: createDetachedStreams(),
  });
  return { routes: built, runs };
}

const call = async (
  handler: RouteHandler | undefined,
  method: string,
  {
    owner = 'alice',
    id = 'chat-1',
    query = '',
    body,
  }: { owner?: string | null; id?: string; query?: string; body?: object },
): Promise<Response> => {
  if (handler === undefined) {
    throw new Error(`no ${method} handler`);
  }
  const headers: Record<string, string> = owner === null ? {} : { 'x-owner': owner };
  const request = new NextRequest(`http://localhost/api/v1/turn/${id}${query}`, {
    method,
    headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handler(request, { params: Promise.resolve({ id }) });
};

describe('streamRoutes', () => {
  it('begins a stream at once, refuses a second while it runs, and says where it is', async () => {
    const { routes: turn, runs } = routes();
    const begun = await call(turn.begin.POST, 'POST', { body: { prompt: 'hi' } });
    expect(begun.status).toBe(ACCEPTED);
    const { id } = (await begun.json()) as { id: string };
    const again = await call(turn.begin.POST, 'POST', { body: { prompt: 'again' } });
    expect(again.status).toBe(STATUS.CONFLICT);
    expect(await again.json()).toEqual({ detail: { message: 'Turn is already running' } });
    expect(runs.size).toBe(1);
    const state = await call(turn.begin.GET, 'GET', {});
    expect(await state.json()).toMatchObject({ id, done: false });
    runs.get('alice/chat-1')?.release();
  });

  it('follows the frames as an event stream from an index, and stops the run', async () => {
    const { routes: turn } = routes();
    await call(turn.begin.POST, 'POST', { body: { prompt: 'hi' } });
    const followed = await call(turn.follow.GET, 'GET', {});
    expect(followed.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(followed.headers.get('x-accel-buffering')).toBe('no');
    const text = followed.text();
    const stopped = await call(turn.stop.POST, 'POST', {});
    expect(await stopped.json()).toEqual({ stopped: true });
    expect(await text).toBe('alice:chat-1:hi[stopped]');
    const fromOne = await call(turn.follow.GET, 'GET', { query: '?from=1' });
    expect(await fromOne.text()).toBe('[stopped]');
    expect(await (await call(turn.stop.POST, 'POST', {})).json()).toEqual({ stopped: false });
  });

  it('keeps each owner’s streams their own', async () => {
    const { routes: turn, runs } = routes();
    await call(turn.begin.POST, 'POST', { body: { prompt: 'mine' } });
    const theirs = await call(turn.follow.GET, 'GET', { owner: 'mallory' });
    expect(theirs.status).toBe(STATUS.NOT_FOUND);
    expect(await (await call(turn.stop.POST, 'POST', { owner: 'mallory' })).json()).toEqual({ stopped: false });
    expect((await call(turn.begin.GET, 'GET', { owner: 'mallory' })).status).toBe(STATUS.NOT_FOUND);
    const own = await call(turn.begin.POST, 'POST', { owner: 'mallory', body: { prompt: 'own' } });
    expect(own.status).toBe(ACCEPTED);
    runs.get('alice/chat-1')?.release();
    runs.get('mallory/chat-1')?.release();
  });

  it('answers the framework’s errors: no owner, a bad index, nothing to follow', async () => {
    const { routes: turn } = routes();
    expect((await call(turn.begin.POST, 'POST', { owner: null, body: { prompt: 'x' } })).status).toBe(STATUS.UNAUTHORIZED);
    expect((await call(turn.follow.GET, 'GET', {})).status).toBe(STATUS.NOT_FOUND);
    await call(turn.begin.POST, 'POST', { body: { prompt: 'x' } });
    const bad = await call(turn.follow.GET, 'GET', { query: '?from=-1' });
    expect(bad.status).toBe(STATUS.UNPROCESSABLE);
    await call(turn.stop.POST, 'POST', {});
  });
});
