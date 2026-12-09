// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { JsonRecord, JsonValue } from './client';
import { useZephyrexConfig } from './ZephyrexProvider';
import { useBrowserValue } from '@/hooks/useBrowserValue';

const DEFAULT_GRAPHQL_PATH = '/graphql';

/**
 * The GraphQL WebSocket URL for the configured `baseUrl`: absolute as given, or same-origin on the
 * page's own origin. Nothing from the page's path, query or fragment is used.
 */
export function subscriptionUrl(baseUrl: string, graphqlPath: string | undefined, origin: string): string {
  const url = new URL(`${baseUrl.replace(/\/$/, '')}${graphqlPath ?? DEFAULT_GRAPHQL_PATH}`, origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export interface SubscriptionOptions {
  query: string;
  /** JSON, compared by value: a new object with the same contents keeps the socket. */
  variables?: JsonRecord;
  onData?: (data: JsonValue) => void;
  onError?: (error: Error) => void;
  enabled?: boolean;
}

/** What a subscription has delivered, and how its socket stands. */
export interface SubscriptionState<T> {
  /** The last `next` payload's data; null until one arrives. */
  data: T | null;
  /** Why the socket can't be opened, or the last error it reported. */
  error: Error | null;
  connected: boolean;
}

export type SocketTarget = { url: string; error: null } | { url: null; error: Error };

/**
 * Where to open the subscription socket, or why it can't be opened. These are the cases in which
 * the WebSocket constructor would throw: a URL that doesn't parse, a fragment, and an insecure
 * `ws:` socket from a secure page.
 */
export function socketTarget(baseUrl: string, graphqlPath: string | undefined, origin: string): SocketTarget {
  let url: URL;
  try {
    url = new URL(subscriptionUrl(baseUrl, graphqlPath, origin));
  } catch {
    return { url: null, error: new Error(`The subscription URL built from "${baseUrl}" is not a valid URL`) };
  }
  if (url.hash !== '') {
    return { url: null, error: new Error(`The subscription URL built from "${baseUrl}" has a fragment`) };
  }
  if (new URL(origin).protocol === 'https:' && url.protocol === 'ws:') {
    return { url: null, error: new Error('A secure page cannot open an insecure (ws:) subscription socket') };
  }
  return { url: url.toString(), error: null };
}

const pageOrigin = (): string => window.location.origin;

/** A GraphQL error as the server formats it; only its message is read. */
const GraphQLErrorSchema = z.looseObject({ message: z.string() });

/**
 * A graphql-transport-ws frame: `next` carries an execution result (data, errors or both), `error`
 * carries the operation's errors as a list.
 */
const FrameSchema = z.looseObject({
  type: z.string().optional(),
  payload: z
    .union([
      z.looseObject({ data: z.json().optional(), errors: z.array(GraphQLErrorSchema).optional() }),
      z.array(GraphQLErrorSchema),
    ])
    .nullish(),
});
type Frame = z.infer<typeof FrameSchema>;

/** One frame from the server, when it is JSON of the protocol's shape; any other frame is ignored. */
function readFrame(text: string): Frame | null {
  try {
    const parsed = FrameSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The first error a frame reports: an `error` frame's list, or a `next` result's `errors`. */
function frameError(frame: Frame): string | null {
  const errors = Array.isArray(frame.payload) ? frame.payload : (frame.payload?.errors ?? []);
  return errors[0]?.message ?? (frame.type === 'error' ? 'Subscription error' : null);
}

/** The data a `next` result carries, if any. */
function frameData(frame: Frame): JsonValue | null {
  return Array.isArray(frame.payload) ? null : (frame.payload?.data ?? null);
}

const NORMAL_CLOSURE = 1000;

/** What one socket has delivered, tagged with the subscription it belongs to. */
interface Delivered<T> {
  socket: string;
  data: T | null;
  error: Error | null;
  connected: boolean;
}

/**
 * A GraphQL subscription over the session's socket (graphql-transport-ws). The socket opens once
 * per URL, query and variables (compared by value, so inline objects are fine) and is not reopened
 * when the caller's callbacks change: the latest `onData`/`onError` are always the ones called.
 *
 * What a socket delivered belongs to it: a new query, new variables or a new URL start again from
 * no data and no error. `connected` means the server acknowledged the connection. An error frame,
 * a result with errors and a close the hook didn't ask for (the server's 4401 Unauthorized or 4403
 * Forbidden, a dropped connection) are reported through `error` and `onError`.
 */
export function useSubscription<T = JsonValue>(options: SubscriptionOptions): SubscriptionState<T> {
  const { config } = useZephyrexConfig();
  const { query, variables, onData, onError, enabled = true } = options;
  const handlers = useRef({ onData, onError });
  useEffect(() => {
    handlers.current = { onData, onError };
  }, [onData, onError]);
  const variablesKey = JSON.stringify(variables ?? null);

  const origin = useBrowserValue<string | null>(pageOrigin, null);
  const target = useMemo(
    () => (origin === null ? null : socketTarget(config.server.baseUrl, config.server.graphqlPath, origin)),
    [config.server.baseUrl, config.server.graphqlPath, origin],
  );
  const configError = enabled ? (target?.error ?? null) : null;
  const url = target?.url ?? null;
  // Which subscription a socket serves: what it delivered is shown only while that one is wanted.
  const socket = enabled && url !== null ? `${url}\n${query}\n${variablesKey}` : null;
  const [delivered, setDelivered] = useState<Delivered<T> | null>(null);
  const current = socket !== null && delivered?.socket === socket ? delivered : null;

  useEffect(() => {
    if (configError !== null) {
      handlers.current.onError?.(configError);
    }
  }, [configError]);

  useEffect(() => {
    if (socket === null || url === null) {
      return undefined;
    }

    // The browser sends the session cookie with the upgrade request; nothing is put in the payload.
    const ws = new WebSocket(url, 'graphql-transport-ws');
    const update = (change: Partial<Omit<Delivered<T>, 'socket'>>): void => {
      setDelivered((prev) => ({
        ...(prev?.socket === socket ? prev : { data: null, error: null, connected: false }),
        ...change,
        socket,
      }));
    };
    let failed = false;
    const fail = (err: Error): void => {
      failed = true;
      update({ error: err });
      handlers.current.onError?.(err);
    };

    ws.onopen = (): void => {
      ws.send(JSON.stringify({ type: 'connection_init', payload: {} }));
    };

    ws.onmessage = (event: MessageEvent): void => {
      // A binary frame reads as no JSON, and is ignored.
      const frame = readFrame(String(event.data));
      if (frame === null) {
        return;
      }
      if (frame.type === 'connection_ack') {
        // The protocol subscribes only once the server has acknowledged the connection.
        update({ connected: true });
        ws.send(
          JSON.stringify({
            id: '1',
            type: 'subscribe',
            payload: { query, variables: z.json().parse(JSON.parse(variablesKey)) },
          }),
        );
      } else if (frame.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
      } else if (frame.type === 'next' || frame.type === 'error') {
        const data = frameData(frame);
        if (data !== null) {
          update({ data: data as T });
          handlers.current.onData?.(data);
        }
        const message = frameError(frame);
        if (message !== null) {
          fail(new Error(message));
        }
      }
    };

    ws.onerror = (): void => {
      fail(new Error('WebSocket connection failed'));
    };

    ws.onclose = (event: CloseEvent): void => {
      update({ connected: false });
      // A failed connection fires `error` then `close`: one report is enough.
      if (!failed && event.code !== NORMAL_CLOSURE) {
        fail(new Error(`The subscription socket closed: ${event.reason === '' ? `code ${event.code}` : event.reason}`));
      }
    };

    return (): void => {
      // Closing a socket that is still connecting fires `error`: not a failure the caller should see.
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      ws.close();
    };
  }, [socket, url, query, variablesKey]);

  return {
    data: current?.data ?? null,
    error: configError ?? current?.error ?? null,
    connected: current?.connected ?? false,
  };
}
