// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { etagOf as authEtagOf } from '@zephyrex/auth';
import { deleteCookie, setCookie } from 'cookies-next/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { isStepUpRequired } from '../api/stepUp';
import {
  ApiError,
  etagOf,
  isAbortError,
  LIST_MAX_ROWS,
  LIST_PAGE_SIZE,
  parseRetryAfter,
  RateLimitError,
  PaymentRequiredError,
  StaleWriteError,
  ZephyrexClient,
} from './client';
import { SESSION_CHANGED_EVENT } from './sessionSignal';

const BASE = 'https://api.example.com';
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_UNAUTHORIZED = 401;
/** A step-up refusal's window and message, as the server words it. */
const STEP_UP_WINDOW = 900;
const SIGN_IN_AGAIN = 'To issue an API key, sign in again: it needs a sign-in within the last 15 minutes';
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_PAYMENT_REQUIRED = 402;
const HTTP_PRECONDITION_FAILED = 412;
const HTTP_UNPROCESSABLE = 422;
const HTTP_PRECONDITION_REQUIRED = 428;
const CREATED = '2026-10-02T21:29:39.141754';
const UPDATED = '2026-10-03T09:14:02.000317';
const SEEN = { created_at: CREATED, updated_at: UPDATED };
const TEAM_PATH = '/v1/team/t1';
const HTTP_TOO_MANY = 429;
/** server-framework's 422 for a failed validation, with these reasons. */
const validationBody = (errors: { type: string; loc: (string | number)[]; msg: string }[]): string =>
  JSON.stringify({ detail: { message: 'Validation error', code: 'validation_error', errors } });
const HTTP_SERVER_ERROR = 500;
/** What a 500 with no readable body says. */
const UNREADABLE_500 = 'The server answered 500';
const HTTP_BAD_GATEWAY = 502;
const HTTP_BAD_REQUEST = 400;
const NOT_FOUND_BODY = '{"detail":"Not found"}';
const RETRY_AFTER_SECONDS = 2;
/** Past the 2 s a write waits out by itself. */
const LONG_RETRY_AFTER_SECONDS = 5;
const MS = 1000;

const client = (baseUrl = `${BASE}/`): ZephyrexClient => new ZephyrexClient({ baseUrl });

const reply = (...responses: Response[]): ReturnType<typeof vi.fn<typeof fetch>> => {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('ZephyrexClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    deleteCookie('zx_csrf');
  });

  it('reads on the session cookie with query params, never a token, and returns the JSON body', async () => {
    setCookie('zx_csrf', 'csrf-1');
    const fetchMock = reply(new Response('{"user":{"id":"u1"}}', { status: HTTP_OK }));
    await expect(client().get('/v1/user', { include: 'teams' })).resolves.toEqual({ user: { id: 'u1' } });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/v1/user?include=teams`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('sends the CSRF token on writes', async () => {
    setCookie('zx_csrf', 'csrf-1');
    const fetchMock = reply(new Response('{}', { status: HTTP_OK }));
    await client().post('/v1/team', { team: { name: 'Alpha' } });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/v1/team`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf-1' },
      body: '{"team":{"name":"Alpha"}}',
    });
  });

  it('works against a same-origin base', async () => {
    const fetchMock = reply(new Response('{}', { status: HTTP_OK }), new Response('{}', { status: HTTP_OK }));
    await client('/api').get('/v1/team', { limit: '5' });
    await client('').get('/v1/team');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/team?limit=5', '/v1/team']);
  });

  it('gives the address of a path on the API, for links as well as requests', () => {
    expect(client().url('/v1/sdk/python/download')).toBe(`${BASE}/v1/sdk/python/download`);
    expect(client('/api').url('/v1/provider/root/status', { extension: 'secret_vault', health: 'true' })).toBe(
      '/api/v1/provider/root/status?extension=secret_vault&health=true',
    );
    expect(client('').url('/v1/sdk', {})).toBe('/v1/sdk');
  });

  it('answers a bodiless 204 with null instead of failing to parse it', async () => {
    reply(new Response(null, { status: HTTP_NO_CONTENT }));
    await expect(client().delete('/v1/provider/instance/i1', SEEN)).resolves.toBeNull();
  });

  describe('guarded writes', () => {
    it("sends the row's version as If-Match on every change to an existing row", async () => {
      setCookie('zx_csrf', 'csrf-1');
      const fetchMock = reply(
        new Response('{}', { status: HTTP_OK }),
        new Response('{}', { status: HTTP_OK }),
        new Response('{}', { status: HTTP_OK }),
        new Response(null, { status: HTTP_NO_CONTENT }),
      );
      const writeHeaders = { 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf-1' };
      await client().put(TEAM_PATH, { team: { name: 'Beta' } }, SEEN);
      await client().patch(`${TEAM_PATH}/user/u1`, { user_team: { role_id: 'r1' } }, { created_at: CREATED });
      await client().postGuarded(`${TEAM_PATH}/archive`, { reason: 'done' }, SEEN);
      await client().delete(TEAM_PATH, SEEN);
      expect(fetchMock.mock.calls.map(([, init]) => [init?.method, init?.headers])).toEqual([
        ['PUT', { ...writeHeaders, 'If-Match': `"${UPDATED}"` }],
        ['PATCH', { ...writeHeaders, 'If-Match': `"${CREATED}"` }],
        ['POST', { ...writeHeaders, 'If-Match': `"${UPDATED}"` }],
        ['DELETE', { ...writeHeaders, 'If-Match': `"${UPDATED}"` }],
      ]);
    });

    it('raises StaleWriteError with the row as it is now when the row changed first', async () => {
      const current = { id: 't1', name: 'Gamma', updated_at: '2026-10-03T18:00:00.000002' };
      reply(new Response(JSON.stringify({ detail: 'Precondition failed', current }), { status: HTTP_PRECONDITION_FAILED }));
      const failure = client().put(TEAM_PATH, { team: { name: 'Beta' } }, SEEN);
      await expect(failure).rejects.toBeInstanceOf(StaleWriteError);
      await expect(failure).rejects.toMatchObject({
        status: HTTP_PRECONDITION_FAILED,
        message: 'Precondition failed',
        current,
      });
    });

    it('leaves current null when a 412 does not carry the row', async () => {
      reply(new Response('', { status: HTTP_PRECONDITION_FAILED }));
      await expect(client().delete(TEAM_PATH, SEEN)).rejects.toMatchObject({ current: null });
    });

    it('raises a plain ApiError when the server requires If-Match and none was sent (428)', async () => {
      reply(new Response('{"detail":"If-Match required"}', { status: HTTP_PRECONDITION_REQUIRED }));
      const failure = client().post('/v1/team', { team: { name: 'Beta' } });
      await expect(failure).rejects.toEqual(new ApiError(HTTP_PRECONDITION_REQUIRED, '{"detail":"If-Match required"}'));
      await expect(failure).rejects.not.toBeInstanceOf(StaleWriteError);
    });

    it('raises PaymentRequiredError naming what the plan lacks and what to upgrade to (402)', async () => {
      reply(
        new Response(JSON.stringify({ detail: { feature: 'calendar_sync', upgrade_to: ['plus', 'pro'] } }), {
          status: HTTP_PAYMENT_REQUIRED,
        }),
      );
      const failure = client().get('/v1/calendar/sync');
      await expect(failure).rejects.toBeInstanceOf(PaymentRequiredError);
      await expect(failure).rejects.toMatchObject({
        status: HTTP_PAYMENT_REQUIRED,
        feature: 'calendar_sync',
        limit: null,
        upgradeTo: ['plus', 'pro'],
        message: 'Your plan does not include calendar sync; upgrade to plus or pro.',
      });
    });

    it('describes a limit the plan would pass', async () => {
      reply(
        new Response(JSON.stringify({ detail: { limit: 'people', allowed: 10, upgrade_to: ['plus'] } }), {
          status: HTTP_PAYMENT_REQUIRED,
        }),
      );
      await expect(client().post('/v1/person', { person: { name: 'Eleventh' } })).rejects.toMatchObject({
        limit: 'people',
        allowed: 10,
        message: 'Your plan allows 10 people; upgrade to plus.',
      });
    });

    it('keeps a plain 402 (a lapsed subscription at sign-in) as its message', async () => {
      reply(new Response('{"detail":"Subscription required"}', { status: HTTP_PAYMENT_REQUIRED }));
      await expect(client().get('/v1/user')).rejects.toMatchObject({
        message: 'Subscription required',
        feature: null,
        upgradeTo: [],
      });
    });
  });

  it('hands the signal to fetch, and a cancelled read rejects with the AbortError, not an ApiError', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      init?.signal?.throwIfAborted();
      return Promise.resolve(new Response('{"teams":[]}', { status: HTTP_OK }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const cancel = new AbortController();
    await client().get('/v1/team', { q: 'ada' }, { signal: cancel.signal });
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(cancel.signal);

    cancel.abort();
    const cancelled = client().get('/v1/team', undefined, { signal: cancel.signal });
    await expect(cancelled).rejects.toSatisfy(isAbortError);
    await expect(cancelled).rejects.not.toBeInstanceOf(ApiError);
    expect(isAbortError(new ApiError(HTTP_NOT_FOUND, NOT_FOUND_BODY))).toBe(false);
  });

  it('raises ApiError with the status and body on failure', async () => {
    reply(new Response(NOT_FOUND_BODY, { status: HTTP_NOT_FOUND }));
    await expect(client().get('/v1/team/missing')).rejects.toEqual(new ApiError(HTTP_NOT_FOUND, NOT_FOUND_BODY));
  });

  describe('list', () => {
    const page = (rows: { id: string }[], hasMore?: boolean): Response =>
      new Response(JSON.stringify({ keys: rows, ...(hasMore === undefined ? {} : { pagination: { has_more: hasMore } }) }), {
        status: HTTP_OK,
      });
    const Row = z.object({ id: z.string() });
    const ROUTE = '/v1/key';

    it('starts by cursor and walks on by offset when the server gives no next_cursor', async () => {
      const fetchMock = reply(page([{ id: 'a' }], true), page([{ id: 'b' }], false));
      await expect(client().list(ROUTE, 'keys', Row, { team_id: 't1' })).resolves.toEqual([{ id: 'a' }, { id: 'b' }]);
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        `${BASE}${ROUTE}?team_id=t1&cursor=&limit=${LIST_PAGE_SIZE}`,
        `${BASE}${ROUTE}?team_id=t1&offset=${LIST_PAGE_SIZE}&limit=${LIST_PAGE_SIZE}`,
      ]);
    });

    it('asks for deleted rows on every page only when includeDeleted is true', async () => {
      const fetchMock = reply(page([{ id: 'a' }], true), page([{ id: 'b' }], false), page([], false));
      await client().list(ROUTE, 'keys', Row, {}, { includeDeleted: true });
      await client().list(ROUTE, 'keys', Row, {}, { includeDeleted: false });
      expect(
        fetchMock.mock.calls.map(([url]) =>
          new URL(url instanceof Request ? url.url : url.toString()).searchParams.get('include_deleted'),
        ),
      ).toEqual(['true', 'true', null]);
    });

    it('sends every page under the caller’s signal', async () => {
      const fetchMock = reply(page([{ id: 'a' }], true), page([{ id: 'b' }], false));
      const { signal } = new AbortController();
      await client().list(ROUTE, 'keys', Row, {}, { signal });
      expect(fetchMock.mock.calls.map(([, init]) => init?.signal)).toEqual([signal, signal]);
    });

    it('stops at an unpaginated answer or an empty page', async () => {
      reply(page([{ id: 'a' }]));
      await expect(client().list(ROUTE, 'keys', Row)).resolves.toEqual([{ id: 'a' }]);
      const fetchMock = reply(page([], true));
      await expect(client().list(ROUTE, 'keys', Row)).resolves.toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('stops at maxRows with a dev warning, asking only for the rows it still needs', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const rows = (from: number, count: number): { id: string }[] =>
        Array.from({ length: count }, (_, index) => ({ id: String(from + index) }));
      const fetchMock = reply(page(rows(0, LIST_PAGE_SIZE), true), page(rows(LIST_PAGE_SIZE, 50), true));
      const read = await client().list(ROUTE, 'keys', Row, {}, { maxRows: LIST_PAGE_SIZE + 50 });
      expect(read).toHaveLength(LIST_PAGE_SIZE + 50);
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        `${BASE}${ROUTE}?cursor=&limit=${LIST_PAGE_SIZE}`,
        `${BASE}${ROUTE}?offset=${LIST_PAGE_SIZE}&limit=50`,
      ]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`list ${ROUTE} stopped at maxRows`));
      warn.mockRestore();
    });

    it('bounds an unbounded call at LIST_MAX_ROWS', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const full = page(
        Array.from({ length: LIST_PAGE_SIZE }, (_, index) => ({ id: String(index) })),
        true,
      );
      const fetchMock = vi.fn<typeof fetch>(async () => Promise.resolve(full.clone()));
      vi.stubGlobal('fetch', fetchMock);
      await expect(client().list(ROUTE, 'keys', Row)).resolves.toHaveLength(LIST_MAX_ROWS);
      expect(fetchMock).toHaveBeenCalledTimes(LIST_MAX_ROWS / LIST_PAGE_SIZE);
      warn.mockRestore();
    });

    it('pages by the server cursor when it gives next_cursor, echoing it as given', async () => {
      const keyed = (rows: { id: string }[], cursor: string | null): Response => {
        const pagination = { has_more: cursor !== null, next_cursor: cursor, total: null };
        return new Response(JSON.stringify({ keys: rows, pagination }), { status: HTTP_OK });
      };
      const fetchMock = reply(keyed([{ id: 'a' }], 'opaque:a/1'), keyed([{ id: 'b' }], null));
      await expect(client().list(ROUTE, 'keys', Row)).resolves.toEqual([{ id: 'a' }, { id: 'b' }]);
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        `${BASE}${ROUTE}?cursor=&limit=${LIST_PAGE_SIZE}`,
        `${BASE}${ROUTE}?cursor=opaque%3Aa%2F1&limit=${LIST_PAGE_SIZE}`,
      ]);
    });

    it('reads by offset from the first page when the query sets its own order or position', async () => {
      const fetchMock = reply(page([{ id: 'a' }], false));
      await client().list(ROUTE, 'keys', Row, { sort_by: 'name' });
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        `${BASE}${ROUTE}?sort_by=name&offset=0&limit=${LIST_PAGE_SIZE}`,
      ]);
    });

    it('falls back to offset when the server refuses the cursor', async () => {
      const refused = new Response('{"detail":"unknown parameter"}', { status: HTTP_BAD_REQUEST });
      const fetchMock = reply(refused, page([{ id: 'a' }], false));
      await expect(client().list(ROUTE, 'keys', Row)).resolves.toEqual([{ id: 'a' }]);
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        `${BASE}${ROUTE}?cursor=&limit=${LIST_PAGE_SIZE}`,
        `${BASE}${ROUTE}?offset=0&limit=${LIST_PAGE_SIZE}`,
      ]);
    });

    it('falls back to offset when the server answers 422 for the cursor', async () => {
      const body = validationBody([{ type: 'value_error', loc: ['query', 'cursor'], msg: 'Invalid cursor' }]);
      const refused = new Response(body, { status: HTTP_UNPROCESSABLE });
      const fetchMock = reply(refused, page([{ id: 'a' }], false));
      await expect(client().list(ROUTE, 'keys', Row)).resolves.toEqual([{ id: 'a' }]);
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        `${BASE}${ROUTE}?cursor=&limit=${LIST_PAGE_SIZE}`,
        `${BASE}${ROUTE}?offset=0&limit=${LIST_PAGE_SIZE}`,
      ]);
    });

    it('throws a 422 that names another parameter, without a second request', async () => {
      const body = validationBody([{ type: 'value_error', loc: ['query', 'team_id'], msg: 'Unknown team' }]);
      const refused = new Response(body, { status: HTTP_UNPROCESSABLE });
      const fetchMock = reply(refused);
      await expect(client().list(ROUTE, 'keys', Row)).rejects.toMatchObject({
        status: HTTP_UNPROCESSABLE,
        message: 'team_id: Unknown team',
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects rows that do not match the schema', async () => {
      reply(page([{ id: 'a' }]));
      await expect(client().list(ROUTE, 'keys', z.object({ name: z.string() }))).rejects.toThrow(z.ZodError);
    });
  });

  describe('on 429', () => {
    const limited = (seconds: number): Response =>
      new Response('slow down', { status: HTTP_TOO_MANY, headers: { 'Retry-After': String(seconds) } });

    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('fails a read at once with RateLimitError and the wait, asking once: the page tries again', async () => {
      const fetchMock = reply(limited(RETRY_AFTER_SECONDS), new Response('{"ok":true}', { status: HTTP_OK }));
      const failure = client()
        .get('/v1/team')
        .catch((error: Error) => error);
      await vi.runAllTimersAsync();
      await expect(failure).resolves.toEqual(new RateLimitError(RETRY_AFTER_SECONDS * MS, 'slow down'));
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('sends a write once more after a Retry-After of 2 s or less', async () => {
      const fetchMock = reply(limited(RETRY_AFTER_SECONDS), new Response('{"ok":true}', { status: HTTP_OK }));
      const pending = client().post('/v1/team', { name: 'Alpha' });
      await vi.advanceTimersByTimeAsync(RETRY_AFTER_SECONDS * MS - 1);
      expect(fetchMock).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fails a write whose short retry is limited again, without a third try', async () => {
      const fetchMock = reply(limited(1), limited(1), limited(1));
      const failure = client()
        .post('/v1/team', { name: 'Alpha' })
        .catch((error: Error) => error);
      await vi.runAllTimersAsync();
      await expect(failure).resolves.toEqual(new RateLimitError(MS, 'slow down'));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fails a write at once when the server asks for longer than 2 s, for the banner to show the wait', async () => {
      const fetchMock = reply(limited(LONG_RETRY_AFTER_SECONDS));
      const failure = client()
        .post('/v1/team', { name: 'Alpha' })
        .catch((error: Error) => error);
      await vi.runAllTimersAsync();
      await expect(failure).resolves.toEqual(new RateLimitError(LONG_RETRY_AFTER_SECONDS * MS, 'slow down'));
      expect(fetchMock).toHaveBeenCalledOnce();
    });
  });
});

/** What `pending` failed with, typed for a guard; null when it succeeded. */
async function rejection<T>(pending: Promise<T>): Promise<Error | null> {
  try {
    await pending;
    return null;
  } catch (error) {
    return error instanceof Error ? error : null;
  }
}

describe('on 401', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('tells the service worker a later session has ended too, when B signs in after A in one page life', async () => {
    vi.resetModules();
    const fresh = await import('./client');
    const posted = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: { controller: { postMessage: posted } } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{"detail":"Not signed in"}', { status: HTTP_UNAUTHORIZED }))),
    );
    const api = new fresh.ZephyrexClient({ baseUrl: BASE });
    // A's session ends with no /logout navigation: the worker is told.
    setCookie('zx_csrf', 'csrf-ada');
    await expect(api.get('/v1/user')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    // B signs in in the same page life, and B's session ends the same way: the worker is told again.
    setCookie('zx_csrf', 'csrf-bea');
    await expect(api.get('/v1/user')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    await expect(api.get('/v1/team')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    expect(posted.mock.calls).toEqual([[fresh.SIGNED_OUT_MESSAGE], [fresh.SIGNED_OUT_MESSAGE]]);
  });

  it('tells the service worker the session has ended, once per session', async () => {
    // A fresh module: "once per session" is the module's own state.
    vi.resetModules();
    const fresh = await import('./client');
    const posted = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: { controller: { postMessage: posted } } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{"detail":"Not signed in"}', { status: HTTP_UNAUTHORIZED }))),
    );
    const signedOut = new fresh.ZephyrexClient({ baseUrl: BASE });
    await expect(signedOut.get('/v1/user')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    await expect(signedOut.get('/v1/team')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    expect(posted.mock.calls).toEqual([[{ type: 'zephyrex:signed-out' }]]);
    expect(fresh.SIGNED_OUT_MESSAGE).toEqual({ type: 'zephyrex:signed-out' });
  });

  it('still rejects, telling no one, in a browser without a service worker', async () => {
    vi.resetModules();
    const fresh = await import('./client');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('', { status: HTTP_UNAUTHORIZED }))),
    );
    // jsdom has no navigator.serviceWorker, as some browsers don't.
    await expect(new fresh.ZephyrexClient({ baseUrl: BASE }).get('/v1/user')).rejects.toMatchObject({
      status: HTTP_UNAUTHORIZED,
    });
  });

  it('tells every session reader on the page to look again, each time', async () => {
    const heard = vi.fn();
    window.addEventListener(SESSION_CHANGED_EVENT, heard);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('', { status: HTTP_UNAUTHORIZED }))),
    );
    await expect(client().get('/v1/user')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    await expect(client().get('/v1/team')).rejects.toMatchObject({ status: HTTP_UNAUTHORIZED });
    window.removeEventListener(SESSION_CHANGED_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('keeps the session through a step-up refusal: typed, no notice, no purge, asked once', async () => {
    const posted = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: { controller: { postMessage: posted } } });
    const fetchMock = vi.fn(async () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ detail: { code: 'step_up_required', message: SIGN_IN_AGAIN, max_age_seconds: STEP_UP_WINDOW } }),
          {
            status: HTTP_UNAUTHORIZED,
            headers: { 'WWW-Authenticate': 'Bearer error="insufficient_user_authentication", max_age=900' },
          },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const heard = vi.fn();
    window.addEventListener(SESSION_CHANGED_EVENT, heard);
    // A session of its own, so a wrong signed-out post could not hide behind once-per-session.
    setCookie('zx_csrf', 'csrf-step-up');
    const refused = await rejection(client().post('/v1/api-key', { api_key: { name: 'ci' } }));
    window.removeEventListener(SESSION_CHANGED_EVENT, heard);
    expect(isStepUpRequired(refused)).toBe(true);
    expect(refused).toMatchObject({ message: SIGN_IN_AGAIN, maxAgeSeconds: STEP_UP_WINDOW, status: HTTP_UNAUTHORIZED });
    expect(refused).not.toBeInstanceOf(ApiError);
    expect(heard).not.toHaveBeenCalled();
    expect(posted).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('still takes an ordinary 401 as the session ending, beside the step-up rule', async () => {
    const heard = vi.fn();
    window.addEventListener(SESSION_CHANGED_EVENT, heard);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{"detail":"Not authenticated"}', { status: HTTP_UNAUTHORIZED }))),
    );
    const refused = await rejection(client().get('/v1/user'));
    window.removeEventListener(SESSION_CHANGED_EVENT, heard);
    expect(isStepUpRequired(refused)).toBe(false);
    expect(refused).toBeInstanceOf(ApiError);
    expect(refused).toMatchObject({ status: HTTP_UNAUTHORIZED, message: 'Not authenticated' });
    expect(heard).toHaveBeenCalledOnce();
  });
});

describe('ApiError', () => {
  it("reads the server's message and the rules a refused value broke", () => {
    const refused = new ApiError(
      HTTP_UNPROCESSABLE,
      '{"detail":{"message":"Password does not meet the policy","failed":["min_length","require_digit"]}}',
    );
    expect(refused.message).toBe('Password does not meet the policy');
    expect(refused.detail).toBe(refused.message);
    expect(refused.failed).toEqual(['min_length', 'require_digit']);
    expect(new ApiError(HTTP_NOT_FOUND, NOT_FOUND_BODY)).toMatchObject({
      message: 'Not found',
      status: HTTP_NOT_FOUND,
      failed: [],
    });
  });

  it('keeps nothing of a refused write’s 422 that echoes the values sent', () => {
    const echoed = JSON.stringify({
      detail: [{ type: 'string_too_short', loc: ['body', 'password'], msg: 'Too short', input: 'hunter2' }],
    });
    const refused = new ApiError(HTTP_UNPROCESSABLE, echoed);
    expect(refused).toMatchObject({
      message: 'password: Too short',
      errors: [{ loc: ['body', 'password'], msg: 'Too short' }],
    });
    expect(refused).not.toHaveProperty('body');
    expect(JSON.stringify({ ...refused, message: refused.message })).not.toContain('hunter2');
  });

  it('shows a failed validation’s reasons, not the bare "Validation error" over them', () => {
    const refused = new ApiError(
      HTTP_UNPROCESSABLE,
      validationBody([
        { type: 'missing', loc: ['body', 'team_id'], msg: 'Team ID is required' },
        { type: 'value_error', loc: ['body', 'items', 0, 'name'], msg: 'Too long' },
        { type: 'value_error', loc: [], msg: 'Give exactly one of email or phone' },
      ]),
    );
    expect(refused).toMatchObject({
      status: HTTP_UNPROCESSABLE,
      message: 'team_id: Team ID is required; items.0.name: Too long; Give exactly one of email or phone',
      code: null,
      fieldErrors: {},
    });
    expect(refused.errors.map(({ loc }) => loc)).toEqual([['body', 'team_id'], ['body', 'items', 0, 'name'], []]);
    // An envelope without reasons keeps its message.
    expect(new ApiError(HTTP_UNPROCESSABLE, validationBody([]))).toMatchObject({ message: 'Validation error', errors: [] });
  });

  it('reads a refused filter’s error as the message, so a list shows why it was refused', () => {
    const refused = new ApiError(
      HTTP_UNPROCESSABLE,
      JSON.stringify({
        detail: { error: 'tags cannot be filtered by eq', invalid_fields: ['tags'], valid_operators: [] },
      }),
    );
    expect(refused).toMatchObject({ message: 'tags cannot be filtered by eq', failed: [], code: null, fields: [] });
  });

  it('falls back to the body when it is not the error shape, or the status when there is none', () => {
    expect(new ApiError(HTTP_BAD_GATEWAY, 'Bad Gateway')).toMatchObject({ message: 'Bad Gateway', failed: [] });
    // JSON with no detail, or nothing at all, says nothing a person can read: name the status.
    expect(new ApiError(HTTP_SERVER_ERROR, '{"error":"boom"}')).toMatchObject({ message: UNREADABLE_500 });
    expect(new ApiError(HTTP_SERVER_ERROR, '{}').message).toBe(UNREADABLE_500);
    expect(new ApiError(HTTP_SERVER_ERROR, '').message).toBe(UNREADABLE_500);
  });

  it('reads a bare JSON string body as the message', () => {
    expect(new ApiError(HTTP_FORBIDDEN, '"include_deleted is for ROOT only"')).toMatchObject({
      message: 'include_deleted is for ROOT only',
      code: null,
      fields: [],
    });
  });

  it("turns a refused write's code and fields into problems per field", () => {
    const refused = (code: string, fields?: string[]): ApiError =>
      new ApiError(HTTP_CONFLICT, JSON.stringify({ detail: { message: `Refused: ${code}`, code, fields } }));
    expect(refused('conflict', ['name', 'team_id'])).toMatchObject({
      message: 'Refused: conflict',
      code: 'conflict',
      fields: ['name', 'team_id'],
      fieldErrors: { name: 'Already in use', team_id: 'Already in use' },
    });
    expect(refused('missing_field', ['email']).fieldErrors).toEqual({ email: 'Required' });
    // The database didn't name the columns: nothing to put beside a field, only the message.
    expect(refused('conflict')).toMatchObject({ fields: [], fieldErrors: {}, message: 'Refused: conflict' });
    expect(refused('invalid_reference', ['agent_id']).fieldErrors).toEqual({});
    const inUse = refused('still_referenced');
    expect(inUse.message).toBe('This is still in use elsewhere, so it can’t be deleted.');
    expect(inUse.detail).toBe('Refused: still_referenced');
    // A code this client doesn't know is none, and the rest of the detail still reads.
    expect(refused('something_new', ['x'])).toMatchObject({
      code: null,
      fieldErrors: {},
      message: 'Refused: something_new',
    });
  });
});

describe('etagOf', () => {
  it('is @zephyrex/auth’s, so both clients send the same If-Match', () => {
    expect(etagOf).toBe(authEtagOf);
    expect(etagOf(SEEN)).toBe(`"${UPDATED}"`);
  });
});

describe('parseRetryAfter', () => {
  it('reads delta-seconds, an HTTP date, or falls back to one second', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-29T12:00:00Z'));
    const withHeader = (value: string | null): Response =>
      new Response(null, value === null ? {} : { headers: { 'Retry-After': value } });
    expect(parseRetryAfter(withHeader('3'))).toBe(3 * MS);
    expect(parseRetryAfter(withHeader('Tue, 29 Sep 2026 12:00:05 GMT'))).toBe(5 * MS);
    expect(parseRetryAfter(withHeader(null))).toBe(MS);
    expect(parseRetryAfter(withHeader('soon'))).toBe(MS);
    vi.useRealTimers();
  });
});

describe('RateLimitError', () => {
  const THIRTY_SECONDS = 30;

  it('tells a person the wait in seconds when the server named one over a second', () => {
    const error = new RateLimitError(THIRTY_SECONDS * MS, 'slow down');
    expect(error.message).toBe('The server is busy. Try again in 30 seconds.');
    // Code still reads the wait exactly.
    expect(error.retryAfterMs).toBe(THIRTY_SECONDS * MS);
  });

  it('says "a moment" for a wait of a second or less, never milliseconds', () => {
    expect(new RateLimitError(0, '').message).toBe('The server is busy. Try again in a moment.');
    expect(new RateLimitError(MS, '').message).toBe('The server is busy. Try again in a moment.');
    expect(new RateLimitError(MS, '').message).not.toMatch(/ms\b/);
  });
});
