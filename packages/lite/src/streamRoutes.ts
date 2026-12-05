// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Routes over a detached stream, in the lite route shape (`RouteMethods`, for a `RouteTable` or a
 * route file of their own):
 *
 * - `begin.POST` starts the stream and answers `202 { id }` at once; `409` while one is running.
 * - `begin.GET` answers where it is, `{ id, done, count }`, or the framework's 404.
 * - `follow.GET` answers its frames as an event stream from `?from=` (0 by default), then live.
 * - `stop.POST` interrupts it and answers `{ stopped }`.
 *
 * A stream's key always starts with its owner's id, so one person never reads or stops another's.
 */
import { type NextRequest, NextResponse } from 'next/server.js';
import { ApiError, apiErrorResponse } from './apiErrors';
import { type BeginOptions, type DetachedStreams, detachedStreams, type StreamRun } from './detachedStreams';
import { notFound, type Owner, type OwnerResolver } from './records';
import type { RouteHandler, RouteMethods } from './routes';
import { STATUS } from './status';

const ACCEPTED = 202;

export interface StreamRouteSpec {
  /** The stream's name in the framework's 404 (`Turn`). */
  name: string;
  owner: OwnerResolver;
  /** The stream's key within its owner, from the route's params (a chat's id). */
  key: (params: Record<string, string>) => string;
  /** Reads the begin request and gives the run to start; throws an `ApiError` to refuse it. */
  start: (request: NextRequest, owner: Owner, params: Record<string, string>) => StreamRun | Promise<StreamRun>;
  /** The stream's last frame when it is stopped or fails. */
  endings?: BeginOptions;
  /** The registry (the shared `detachedStreams` by default). */
  streams?: DetachedStreams;
}

export interface StreamRoutes {
  begin: RouteMethods;
  follow: RouteMethods;
  stop: RouteMethods;
}

/** The index a follower starts from: `?from=`, a whole number, 0 when absent. */
function fromIndex(request: NextRequest): number {
  const raw = request.nextUrl.searchParams.get('from');
  if (raw === null || raw === '') {
    return 0;
  }
  if (!/^\d+$/u.test(raw)) {
    throw new ApiError(STATUS.UNPROCESSABLE, 'from must be a whole number');
  }
  return Number(raw);
}

/** Begin, follow and stop for one kind of detached stream. */
export function streamRoutes({
  name,
  owner,
  key,
  start,
  endings,
  streams = detachedStreams,
}: StreamRouteSpec): StreamRoutes {
  /** The request's owner and its stream's key. */
  const resolve = async (
    request: NextRequest,
    context: { params: Promise<Record<string, string>> },
  ): Promise<{ user: Owner; params: Record<string, string>; streamKey: string }> => {
    const user = await owner(request);
    const params = await context.params;
    return { user, params, streamKey: `${user.id}\u0000${key(params)}` };
  };

  const handle =
    (
      answer: (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<NextResponse>,
    ): RouteHandler =>
    async (request, context) => {
      try {
        return await answer(request, context);
      } catch (error) {
        return apiErrorResponse(error);
      }
    };

  return {
    begin: {
      POST: handle(async (request, context) => {
        const { user, params, streamKey } = await resolve(request, context);
        if (streams.now(streamKey)?.done === false) {
          throw new ApiError(STATUS.CONFLICT, `${name} is already running`);
        }
        const run = await start(request, user, params);
        const id = streams.begin(streamKey, run, endings);
        if (id === null) {
          throw new ApiError(STATUS.CONFLICT, `${name} is already running`);
        }
        return NextResponse.json({ id }, { status: ACCEPTED });
      }),
      GET: handle(async (request, context) => {
        const { streamKey } = await resolve(request, context);
        const now = streams.now(streamKey);
        if (now === null) {
          throw notFound(name);
        }
        return NextResponse.json(now);
      }),
    },
    follow: {
      GET: handle(async (request, context) => {
        const { streamKey } = await resolve(request, context);
        const from = fromIndex(request);
        const now = streams.now(streamKey);
        const body = streams.follow(streamKey, from);
        if (now === null || body === null) {
          throw notFound(name);
        }
        return new NextResponse(body, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            // Proxies (nginx, HAProxy's buffering) pass each frame on as it comes.
            'X-Accel-Buffering': 'no',
            'X-Stream-Id': now.id,
          },
        });
      }),
    },
    stop: {
      POST: handle(async (request, context) => {
        const { streamKey } = await resolve(request, context);
        return NextResponse.json({ stopped: streams.stop(streamKey) });
      }),
    },
  };
}
