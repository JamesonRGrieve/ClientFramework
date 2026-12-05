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

const FrameSchema = z.looseObject({
  type: z.string().optional(),
  payload: z.looseObject({ data: z.json().optional(), message: z.string().optional() }).nullish(),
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

/**
 * A GraphQL subscription over the session's socket. The socket opens once per URL, query and
 * variables (compared by value, so inline objects are fine) and is not reopened when the caller's
 * callbacks change: the latest `onData`/`onError` are always the ones called.
 */
export function useSubscription<T = JsonValue>(options: SubscriptionOptions): SubscriptionState<T> {
  const { config } = useZephyrexConfig();
  const [data, setData] = useState<T | null>(null);
  const [socketError, setSocketError] = useState<Error | null>(null);
  const [connected, setConnected] = useState(false);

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

  useEffect(() => {
    if (configError !== null) {
      handlers.current.onError?.(configError);
    }
  }, [configError]);

  useEffect(() => {
    if (!enabled || url === null) {
      return undefined;
    }

    // The browser sends the session cookie with the upgrade request; nothing is put in the payload.
    const ws = new WebSocket(url, 'graphql-transport-ws');
    const fail = (err: Error): void => {
      setSocketError(err);
      handlers.current.onError?.(err);
    };

    ws.onopen = (): void => {
      setConnected(true);
      ws.send(JSON.stringify({ type: 'connection_init', payload: {} }));
      ws.send(
        JSON.stringify({
          id: '1',
          type: 'subscribe',
          payload: { query, variables: z.json().parse(JSON.parse(variablesKey)) },
        }),
      );
    };

    ws.onmessage = (event: MessageEvent): void => {
      // A binary frame reads as no JSON, and is ignored.
      const message = readFrame(String(event.data));
      if (message?.type === 'next' && message.payload?.data !== undefined && message.payload.data !== null) {
        setData(message.payload.data as T);
        handlers.current.onData?.(message.payload.data);
      }
      if (message?.type === 'error') {
        fail(new Error(message.payload?.message ?? 'Subscription error'));
      }
    };

    ws.onerror = (): void => {
      fail(new Error('WebSocket connection failed'));
    };

    ws.onclose = (): void => {
      setConnected(false);
    };

    return (): void => {
      // Closing a socket that is still connecting fires `error`: not a failure the caller should see.
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      ws.close();
      setConnected(false);
    };
  }, [url, query, variablesKey, enabled]);

  return { data, error: configError ?? socketError, connected };
}
