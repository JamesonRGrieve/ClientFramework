// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { deleteCookie, setCookie } from 'cookies-next/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, configureApiClient, getApiClient } from './client';
import { ApiError } from './errors';
import { isStepUpRequired } from './stepUp';

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_TOO_MANY = 429;
/** Past the 2 s a write waits out by itself. */
const LONG_RETRY_AFTER_SECONDS = 5;
const TOO_MANY_DETAIL = 'Too many requests';

const answering = (response: Response): ReturnType<typeof vi.fn<typeof fetch>> =>
  vi.fn<typeof fetch>(async () => Promise.resolve(response));

const json = (body: object, init: ResponseInit = {}): Response =>
  new Response(JSON.stringify(body), {
    status: HTTP_OK,
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });

const sent = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>): { url: string; init: RequestInit } => {
  const [url, init] = fetchImpl.mock.calls[0] ?? ['', {}];
  return { url: url instanceof Request ? url.url : String(url), init: init ?? {} };
};

/** What `pending` failed with, typed for a guard; null when it succeeded. */
async function rejection<T>(pending: Promise<T>): Promise<Error | null> {
  try {
    await pending;
    return null;
  } catch (error) {
    return error instanceof Error ? error : null;
  }
}

describe('ApiClient', () => {
  afterEach(() => {
    deleteCookie('zx_csrf');
  });

  it('rides the session cookie on the app’s origin, with the CSRF token on writes only', async () => {
    setCookie('zx_csrf', 'csrf-1');
    const fetchImpl = answering(json({ team: { id: 't1' } }));
    const client = new ApiClient({ baseUrl: '/api/', fetchImpl });
    const response = await client.create('team', { team: { name: 'Alpha' } });
    expect(response.data).toEqual({ team: { id: 't1' } });
    const { url, init } = sent(fetchImpl);
    expect(url).toBe('/api/v1/team');
    expect(init.credentials).toBe('same-origin');
    const headers = new Headers(init.headers);
    expect(headers.get('X-CSRF-Token')).toBe('csrf-1');
    expect(headers.get('Authorization')).toBeNull();

    const reads = answering(json({ teams: [] }));
    await new ApiClient({ fetchImpl: reads }).get('/v1/team', { query: { limit: 5, skip: undefined } });
    expect(sent(reads).url).toBe('/v1/team?limit=5');
    expect(new Headers(sent(reads).init.headers).get('X-CSRF-Token')).toBeNull();
  });

  it('sends an API key instead where there is no browser session', async () => {
    const fetchImpl = answering(new Response(null, { status: HTTP_NO_CONTENT }));
    const client = new ApiClient({
      baseUrl: 'https://api.example.com',
      authHeader: (): string => 'Bearer key-1',
      fetchImpl,
    });
    await expect(client.read('team', 't/1')).resolves.toMatchObject({ data: undefined, status: HTTP_NO_CONTENT });
    expect(sent(fetchImpl).url).toBe('https://api.example.com/v1/team/t%2F1');
    expect(new Headers(sent(fetchImpl).init.headers).get('Authorization')).toBe('Bearer key-1');
  });

  it('reports rate limits and raises the server’s error', async () => {
    const onRateLimit = vi.fn();
    const fetchImpl = answering(
      json({ detail: TOO_MANY_DETAIL }, { status: HTTP_TOO_MANY, headers: { 'Retry-After': '3' } }),
    );
    const failure = new ApiClient({ fetchImpl, onRateLimit }).get('/v1/team');
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: HTTP_TOO_MANY, detail: TOO_MANY_DETAIL });
    expect(onRateLimit).toHaveBeenCalled();
  });

  describe('on 429, by the same rule as ZephyrexClient', () => {
    const limited = (seconds: number): Response =>
      json({ detail: TOO_MANY_DETAIL }, { status: HTTP_TOO_MANY, headers: { 'Retry-After': String(seconds) } });
    const repliesInTurn = (...responses: Response[]): ReturnType<typeof vi.fn<typeof fetch>> => {
      const fetchImpl = vi.fn<typeof fetch>();
      for (const response of responses) {
        fetchImpl.mockResolvedValueOnce(response);
      }
      return fetchImpl;
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('fails a read at once, carrying the wait: asked once, the page tries again', async () => {
      vi.useFakeTimers();
      const fetchImpl = repliesInTurn(limited(LONG_RETRY_AFTER_SECONDS), json({ teams: [] }));
      const failure = new ApiClient({ fetchImpl }).get('/v1/team').catch((error: Error) => error);
      await vi.runAllTimersAsync();
      await expect(failure).resolves.toMatchObject({ status: HTTP_TOO_MANY, retryAfter: LONG_RETRY_AFTER_SECONDS });
      expect(fetchImpl).toHaveBeenCalledOnce();
    });

    it('sends a write once more after a Retry-After of 2 s or less', async () => {
      vi.useFakeTimers();
      const fetchImpl = repliesInTurn(limited(1), json({ team: { id: 't1' } }));
      const created = new ApiClient({ fetchImpl }).post('/v1/team', { name: 'Alpha' });
      await vi.runAllTimersAsync();
      await expect(created).resolves.toMatchObject({ status: HTTP_OK, data: { team: { id: 't1' } } });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('fails a write at once when the server asks for longer than 2 s', async () => {
      vi.useFakeTimers();
      const fetchImpl = repliesInTurn(limited(LONG_RETRY_AFTER_SECONDS), json({ team: { id: 't1' } }));
      const failure = new ApiClient({ fetchImpl }).post('/v1/team', { name: 'Alpha' }).catch((error: Error) => error);
      await vi.runAllTimersAsync();
      await expect(failure).resolves.toMatchObject({ status: HTTP_TOO_MANY, retryAfter: LONG_RETRY_AFTER_SECONDS });
      expect(fetchImpl).toHaveBeenCalledOnce();
    });
  });

  it('cancels a search or read through its signal: the AbortError rejects, and nothing is reported', async () => {
    const onRateLimit = vi.fn();
    const onDeprecation = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
      init?.signal?.throwIfAborted();
      return Promise.resolve(json({ items: [] }));
    });
    const client = new ApiClient({ fetchImpl, onRateLimit, onDeprecation });
    const cancel = new AbortController();
    await client.search('watch_item', {}, undefined, { signal: cancel.signal });
    await client.read('watch_item', 'w1', { signal: cancel.signal });
    expect(fetchImpl.mock.calls.map(([, init]) => init?.signal)).toEqual([cancel.signal, cancel.signal]);

    cancel.abort();
    const failure = client.search('watch_item', {}, undefined, { signal: cancel.signal });
    await expect(failure).rejects.toMatchObject({ name: 'AbortError' });
    await expect(failure).rejects.not.toBeInstanceOf(ApiError);
    expect(onRateLimit).not.toHaveBeenCalled();
    expect(onDeprecation).not.toHaveBeenCalled();
  });

  it('asks for deleted rows as a query parameter, on a search too, and only when includeDeleted is true', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Promise.resolve(json({ items: [] })));
    const client = new ApiClient({ fetchImpl });
    await client.search('watch_item', {}, undefined, { includeDeleted: true });
    await client.read('watch_item', 'w1', { includeDeleted: true });
    await client.list('watch_item', { includeDeleted: true, query: { limit: 5 } });
    await client.list('watch_item', { includeDeleted: false });
    expect(fetchImpl.mock.calls.map(([url]) => (url instanceof Request ? url.url : url.toString()))).toEqual([
      '/v1/watch_item/search?include_deleted=true',
      '/v1/watch_item/w1?include_deleted=true',
      '/v1/watch_item?limit=5&include_deleted=true',
      '/v1/watch_item',
    ]);
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ watch_item: {} }));
  });

  it('searches with the criteria under the resource’s key and the paging in the query string', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Promise.resolve(json({ items: [] })));
    const client = new ApiClient({ fetchImpl });
    await client.search('watch_item', { title: { inc: 'dune' }, year: { gteq: 1984 } }, { limit: 20, sort_by: 'title' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('/v1/watch_item/search?limit=20&sort_by=title');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ watch_item: { title: { inc: 'dune' }, year: { gteq: 1984 } } }));
  });

  describe('on 401', () => {
    const HTTP_UNAUTHORIZED = 401;
    const STEP_UP_WINDOW = 900;
    const SIGN_IN_AGAIN = 'To switch off a second factor, sign in again';

    it('throws a step-up refusal as its own type, sent once', async () => {
      const fetchImpl = answering(
        json(
          { detail: { code: 'step_up_required', message: SIGN_IN_AGAIN, max_age_seconds: STEP_UP_WINDOW } },
          { status: HTTP_UNAUTHORIZED },
        ),
      );
      const refused = await rejection(new ApiClient({ baseUrl: '', fetchImpl }).post('/v1/user/mfa/m1/disable'));
      expect(isStepUpRequired(refused)).toBe(true);
      expect(refused).toMatchObject({ message: SIGN_IN_AGAIN, maxAgeSeconds: STEP_UP_WINDOW, status: HTTP_UNAUTHORIZED });
      expect(refused).not.toBeInstanceOf(ApiError);
      expect(fetchImpl).toHaveBeenCalledOnce();
    });

    it('throws any other 401 as an ApiError, as before', async () => {
      const fetchImpl = answering(json({ detail: 'Not authenticated' }, { status: HTTP_UNAUTHORIZED }));
      const refused = await rejection(new ApiClient({ baseUrl: '', fetchImpl }).get('/v1/user'));
      expect(isStepUpRequired(refused)).toBe(false);
      expect(refused).toBeInstanceOf(ApiError);
      expect(refused).toMatchObject({ status: HTTP_UNAUTHORIZED, message: 'Not authenticated' });
    });
  });
});

describe('configureApiClient', () => {
  it('keeps options set before, so a listener added later keeps the app’s base URL', async () => {
    const fetchImpl = answering(json({}));
    configureApiClient({ baseUrl: '/api', fetchImpl });
    configureApiClient({ onDeprecation: vi.fn() });
    await getApiClient().get('/v1/user');
    expect(sent(fetchImpl).url).toBe('/api/v1/user');
  });
});
