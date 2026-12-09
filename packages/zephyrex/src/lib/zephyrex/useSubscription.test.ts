// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { socketTarget, subscriptionUrl, useSubscription } from './useSubscription';
import { TestWrapper, wrapperWith } from '@/testing/TestWrapper';

const QUERY = 'subscription { test }';
const SECURE_PAGE = 'https://app.example.com';
const UNPARSEABLE_BASE_URL = 'http://[bad';
const NOT_ALLOWED = 'Not allowed';
const RESOLVER_FAILED = 'Resolver failed';
/** Close codes: graphql-transport-ws's own (strawberry sends these), and the WebSocket ones. */
const UNAUTHORIZED = 4401;
const FORBIDDEN = 4403;
const INIT_TIMEOUT = 4408;
const NORMAL_CLOSURE = 1000;
const ABNORMAL_CLOSURE = 1006;
const FIRST_SERVER = 'http://localhost:1996';

/** A socket the test plays the server's side of: it keeps what the hook sends, and delivers frames. */
class ServerSocket {
  static opened: ServerSocket[] = [];
  readonly sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor() {
    ServerSocket.opened.push(this);
  }

  send(text: string): void {
    this.sent.push(JSON.parse(text));
  }

  close(): void {
    // The hook detaches its handlers first: nothing to deliver.
  }

  /** A frame from the server. */
  play(frame: object): void {
    act(() => this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(frame) })));
  }

  /** The server opens and acknowledges the connection. */
  accept(): void {
    act(() => this.onopen?.());
    this.play({ type: 'connection_ack' });
  }
}

const latest = (): ServerSocket => {
  const socket = ServerSocket.opened.at(-1);
  if (socket === undefined) {
    throw new Error('No socket was opened');
  }
  return socket;
};

describe('useSubscription', () => {
  it('starts disconnected when disabled', () => {
    const { result } = renderHook(() => useSubscription({ query: QUERY, enabled: false }), {
      wrapper: TestWrapper,
    });
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.connected).toBe(false);
  });

  it('builds the socket URL from configuration and the page origin only', () => {
    expect(subscriptionUrl('', undefined, SECURE_PAGE)).toBe('wss://app.example.com/graphql');
    expect(subscriptionUrl('/api/', '/gql', 'http://localhost:1109')).toBe('ws://localhost:1109/api/gql');
    expect(subscriptionUrl('https://api.example.com', undefined, SECURE_PAGE)).toBe('wss://api.example.com/graphql');
  });

  it('opens the socket when the URL is one the WebSocket constructor accepts', () => {
    expect(socketTarget('/api', undefined, SECURE_PAGE)).toEqual({
      url: 'wss://app.example.com/api/graphql',
      error: null,
    });
    expect(socketTarget('http://localhost:8000', undefined, 'http://localhost:1109').url).toBe(
      'ws://localhost:8000/graphql',
    );
  });

  it('reports a URL that does not parse instead of opening a socket', () => {
    const target = socketTarget(UNPARSEABLE_BASE_URL, undefined, SECURE_PAGE);
    expect(target.url).toBeNull();
    expect(target.error?.message).toContain('not a valid URL');
  });

  it('reports a URL with a fragment instead of opening a socket', () => {
    const target = socketTarget('https://api.example.com/#x', undefined, SECURE_PAGE);
    expect(target.url).toBeNull();
    expect(target.error?.message).toContain('fragment');
  });

  it('reports an insecure socket from a secure page instead of opening one', () => {
    const target = socketTarget('http://api.example.com', undefined, SECURE_PAGE);
    expect(target.url).toBeNull();
    expect(target.error?.message).toContain('insecure');
  });

  it('reports a configuration error through the hook and onError without opening a socket', () => {
    const errors: Error[] = [];
    const { result } = renderHook(() => useSubscription({ query: QUERY, onError: (error) => errors.push(error) }), {
      wrapper: wrapperWith({ server: { baseUrl: UNPARSEABLE_BASE_URL } }),
    });
    expect(result.current.error?.message).toContain('not a valid URL');
    expect(errors).toHaveLength(1);
    expect(result.current.connected).toBe(false);
  });

  describe('over a socket', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      ServerSocket.opened = [];
    });

    it('subscribes only once the server acknowledges the connection, and answers its pings', () => {
      vi.stubGlobal('WebSocket', ServerSocket);
      const { result } = renderHook(() => useSubscription({ query: QUERY, variables: { id: '1' } }), {
        wrapper: TestWrapper,
      });
      const socket = latest();
      act(() => socket.onopen?.());
      expect(socket.sent).toEqual([{ type: 'connection_init', payload: {} }]);
      expect(result.current.connected).toBe(false);
      socket.play({ type: 'connection_ack' });
      expect(result.current.connected).toBe(true);
      expect(socket.sent[1]).toEqual({ id: '1', type: 'subscribe', payload: { query: QUERY, variables: { id: '1' } } });
      socket.play({ type: 'ping' });
      expect(socket.sent[2]).toEqual({ type: 'pong' });
    });

    it('delivers data, and reports an error frame’s errors and a result’s errors', () => {
      vi.stubGlobal('WebSocket', ServerSocket);
      const errors: string[] = [];
      const { result } = renderHook(
        () => useSubscription({ query: QUERY, onError: (error) => errors.push(error.message) }),
        { wrapper: TestWrapper },
      );
      const socket = latest();
      socket.accept();
      socket.play({ id: '1', type: 'next', payload: { data: { test: 1 } } });
      expect(result.current.data).toEqual({ test: 1 });
      socket.play({ id: '1', type: 'next', payload: { data: null, errors: [{ message: RESOLVER_FAILED }] } });
      expect(result.current.error?.message).toBe(RESOLVER_FAILED);
      // graphql-transport-ws sends an operation's errors as a list.
      socket.play({ id: '1', type: 'error', payload: [{ message: NOT_ALLOWED }] });
      expect(result.current.error?.message).toBe(NOT_ALLOWED);
      expect(errors).toEqual([RESOLVER_FAILED, NOT_ALLOWED]);
    });

    it.each([
      [UNAUTHORIZED, 'Unauthorized', 'Unauthorized'],
      [FORBIDDEN, 'Forbidden', 'Forbidden'],
      [INIT_TIMEOUT, 'Connection initialisation timeout', 'Connection initialisation timeout'],
      [ABNORMAL_CLOSURE, '', `code ${ABNORMAL_CLOSURE}`],
    ])('reports a close it did not ask for (%i) once, with the server’s reason', (code, reason, said) => {
      vi.stubGlobal('WebSocket', ServerSocket);
      const errors: string[] = [];
      const { result } = renderHook(
        () => useSubscription({ query: QUERY, onError: (error) => errors.push(error.message) }),
        { wrapper: TestWrapper },
      );
      const socket = latest();
      socket.accept();
      act(() => socket.onclose?.(new CloseEvent('close', { code, reason })));
      expect(result.current.connected).toBe(false);
      expect(result.current.error?.message).toBe(`The subscription socket closed: ${said}`);
      expect(errors).toHaveLength(1);
    });

    it('reports a connection that fails (error, then close) once, and a normal close not at all', () => {
      vi.stubGlobal('WebSocket', ServerSocket);
      const errors: string[] = [];
      const { result } = renderHook(
        () => useSubscription({ query: QUERY, onError: (error) => errors.push(error.message) }),
        { wrapper: TestWrapper },
      );
      const failing = latest();
      act(() => failing.onerror?.());
      act(() => failing.onclose?.(new CloseEvent('close', { code: ABNORMAL_CLOSURE })));
      expect(result.current.error?.message).toBe('WebSocket connection failed');
      expect(errors).toEqual(['WebSocket connection failed']);
      const closedNormally = renderHook(() => useSubscription({ query: QUERY }), { wrapper: TestWrapper });
      const socket = latest();
      socket.accept();
      act(() => socket.onclose?.(new CloseEvent('close', { code: NORMAL_CLOSURE })));
      expect(closedNormally.result.current).toEqual({ data: null, error: null, connected: false });
    });

    it.each([
      ['query', { query: 'subscription { other }', id: '1', baseUrl: FIRST_SERVER }],
      ['variables', { query: QUERY, id: '2', baseUrl: FIRST_SERVER }],
      ['URL', { query: QUERY, id: '1', baseUrl: 'http://localhost:2007' }],
    ])('starts from no data and no error on a new %s', (_change, next) => {
      vi.stubGlobal('WebSocket', ServerSocket);
      let baseUrl = FIRST_SERVER;
      const wrapper = ({ children }: { children: ReactNode }): ReactNode =>
        wrapperWith({ server: { baseUrl } })({ children });
      const { result, rerender } = renderHook(
        ({ query, id }: { query: string; id: string }) => useSubscription({ query, variables: { id } }),
        { wrapper, initialProps: { query: QUERY, id: '1' } },
      );
      const first = latest();
      first.accept();
      first.play({ id: '1', type: 'next', payload: { data: { test: 1 } } });
      first.play({ id: '1', type: 'error', payload: [{ message: NOT_ALLOWED }] });
      expect(result.current).toEqual({ data: { test: 1 }, error: new Error(NOT_ALLOWED), connected: true });
      baseUrl = next.baseUrl;
      rerender({ query: next.query, id: next.id });
      expect(latest()).not.toBe(first);
      expect(result.current).toEqual({ data: null, error: null, connected: false });
    });
  });

  it('returns hook shape', () => {
    const { result } = renderHook(() => useSubscription({ query: QUERY, enabled: false }), {
      wrapper: TestWrapper,
    });
    expect(result.current).toHaveProperty('data');
    expect(result.current).toHaveProperty('error');
    expect(result.current).toHaveProperty('connected');
  });
});
