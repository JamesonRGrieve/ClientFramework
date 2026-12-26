// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { csrfHeaders, etagOf, SESSION_CREDENTIALS, type Versioned } from '@zephyrex/auth';
import { z } from 'zod';
import { readRetryAfter, sendWithShortRateLimitRetry } from '../api/rateLimit';
import { sessionIdentity } from './sessionCache';
import { answerUnauthorized } from './sessionEnd';
import { devWarning } from '@/lib/log';

// The worker's signed-out message moved to sessionEnd with the 401 handling; still exported here.
export { SIGNED_OUT_MESSAGE } from './sessionEnd';

/** The wait a 429 without a readable Retry-After still carries. */
const BASE_BACKOFF_MS = 1000;
const TOO_MANY_REQUESTS = 429;
const NO_CONTENT = 204;
const ERROR_PREVIEW_CHARS = 200;

const JsonSchema = z.json();
/** A decoded JSON body. Callers validate it against their own schema. */
export type JsonValue = z.infer<typeof JsonSchema>;
/** A request body: JSON, where an `undefined` field is simply left out. */
export type JsonBody =
  string | number | boolean | null | readonly JsonBody[] | { readonly [key: string]: JsonBody | undefined };
/** A JSON object body: each field JSON, or left out. */
export type JsonRecord = { readonly [key: string]: JsonBody | undefined };

export interface ZephyrexClientConfig {
  /** The API base: '' or '/api' when the app proxies the API on its own origin, else absolute. */
  baseUrl: string;
}

const MS_PER_SECOND = 1000;

/**
 * What a person reads for a 429: the wait in whole seconds when the server named one over a second,
 * else "a moment". Never milliseconds; code reads `retryAfterMs`.
 */
function rateLimitMessage(retryAfterMs: number): string {
  if (retryAfterMs > MS_PER_SECOND) {
    return `The server is busy. Try again in ${String(Math.ceil(retryAfterMs / MS_PER_SECOND))} seconds.`;
  }
  return 'The server is busy. Try again in a moment.';
}

/** The server answered 429 and it stands; `retryAfterMs` is the wait it asked for. */
export class RateLimitError extends Error {
  constructor(
    readonly retryAfterMs: number,
    readonly body: string,
  ) {
    super(rateLimitMessage(retryAfterMs));
    this.name = 'RateLimitError';
  }
}
/** Why the database refused a write (409 or 422), as the server names it. */
export type IntegrityCode = 'conflict' | 'invalid_reference' | 'missing_field' | 'still_referenced';

const IntegrityCodeSchema = z.enum(['conflict', 'invalid_reference', 'missing_field', 'still_referenced']);

/**
 * One reason a request failed validation (a 422): where, as FastAPI writes it (`['body', 'email']`,
 * `['query', 'cursor']`, `['path', 'id']`), and why. Only these two are read: the server's entry
 * can carry the value sent, which is never kept.
 */
export interface ValidationFailure {
  loc: readonly (string | number)[];
  msg: string;
}

const ValidationFailureSchema = z.object({
  loc: z.array(z.union([z.string(), z.number()])).catch([]),
  msg: z.string(),
});

/** A 422's reasons, read leniently: a list that isn't readable is none. */
const ValidationFailuresSchema = z.array(ValidationFailureSchema).optional().catch(undefined);

/** The message the server puts over a 422's reasons. */
const VALIDATION_MESSAGE = 'Validation error';

/** FastAPI's own 422 (its detail the list of reasons alone), read as the server's envelope. */
const FASTAPI_REFUSAL = { message: VALIDATION_MESSAGE, failed: undefined, code: undefined, fields: undefined };

/**
 * The server's error body: a message, or a message with the rules a refused value broke, or a
 * refused write's code and the columns it names, or a failed validation's reasons (`errors`, each
 * `{ loc, msg }`, under "Validation error"; FastAPI's own refusal sends the list as the whole
 * detail), or a refused filter's `error` (a field that can't be filtered, an operator its type
 * doesn't take, a value outside its choices). Some refusals (include_deleted's 403) send the
 * message alone as the whole body, a bare JSON string.
 */
const ErrorBodySchema = z.union([
  z.string(),
  z.object({
    detail: z.union([
      z.string(),
      z.object({
        message: z.string(),
        failed: z.array(z.string()).optional(),
        // Read leniently: a code this client doesn't know is simply none.
        code: IntegrityCodeSchema.optional().catch(undefined),
        fields: z.array(z.string()).optional(),
        errors: ValidationFailuresSchema,
      }),
      z.object({ error: z.string() }).transform(({ error }) => error),
      z.array(ValidationFailureSchema).transform((errors) => ({ ...FASTAPI_REFUSAL, errors })),
    ]),
  }),
]);

interface ErrorDetail {
  detail: string;
  failed: readonly string[];
  code: IntegrityCode | null;
  fields: readonly string[];
  errors: readonly ValidationFailure[];
}

/** Where a request's value came from, the first part of a `loc`; a person needs only the field. */
const LOCATION_SOURCES: ReadonlySet<string | number> = new Set(['body', 'query', 'path', 'header', 'cookie']);

/** One reason as a person reads it: the field it names, then why (`email: Field required`). */
function reasonText({ loc, msg }: ValidationFailure): string {
  const field = (LOCATION_SOURCES.has(loc[0] ?? '') ? loc.slice(1) : loc).join('.');
  return field === '' ? msg : `${field}: ${msg}`;
}

/**
 * The message to show: a failed validation's reasons, since its message ("Validation error") says
 * only that it failed; otherwise the server's message.
 */
function shownMessage(message: string, errors: readonly ValidationFailure[]): string {
  return errors.length === 0 ? message : errors.map(reasonText).join('; ');
}

/**
 * `body`'s message, `failed`, `code` and `fields`, when it is the server's error shape. A body that
 * is plain text is the message itself (its start). A body that is JSON without a detail (`{}`,
 * `{"error": …}`), or an empty one, says nothing a person can read, so the message names the status.
 */
function errorDetail(status: number, body: string): ErrorDetail {
  const said = (detail: string): ErrorDetail => ({ detail, failed: [], code: null, fields: [], errors: [] });
  const unreadable = said(`The server answered ${String(status)}`);
  if (body.trim() === '') {
    return unreadable;
  }
  try {
    const parsed = ErrorBodySchema.safeParse(JSON.parse(body));
    if (!parsed.success) {
      return unreadable;
    }
    if (typeof parsed.data === 'string') {
      return said(parsed.data);
    }
    const { detail } = parsed.data;
    if (typeof detail === 'string') {
      return said(detail);
    }
    const errors = detail.errors ?? [];
    return {
      detail: shownMessage(detail.message, errors),
      failed: detail.failed ?? [],
      code: detail.code ?? null,
      fields: detail.fields ?? [],
      errors,
    };
  } catch {
    // Not JSON: the body is the message.
  }
  return said(body.slice(0, ERROR_PREVIEW_CHARS));
}

/** What a form shows beside a field the database refused, by code. */
const FIELD_PROBLEMS: Partial<Record<IntegrityCode, string>> = {
  conflict: 'Already in use',
  missing_field: 'Required',
};

/** The notice for a delete refused because other rows still refer to the row. */
const STILL_REFERENCED = 'This is still in use elsewhere, so it can’t be deleted.';

/**
 * A non-2xx answer. Its message is the server's `detail`, fit to show the user; `failed` names the
 * rules a refused value broke (e.g. the password policy's), when the server listed them. A failed
 * validation (422) carries its reasons in `errors`, each where and why, and its message is those
 * reasons (`email: Field required`), not the bare "Validation error" over them.
 *
 * A write the database refused carries its `code` and the columns it names in `fields` (none when
 * the database didn't say). `fieldErrors` turns a unique clash (`conflict`) or a missing value
 * (`missing_field`) into a problem per field, for a form to show beside each; a delete of a row
 * others still refer to (`still_referenced`) reads as a plain "still in use" message.
 *
 * The answer's body is read for these and not kept: a refused write's 422 can echo the values sent
 * (a password among them), and an error travels far, into logs and error reporting.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly failed: readonly string[];
  readonly code: IntegrityCode | null;
  readonly fields: readonly string[];
  readonly errors: readonly ValidationFailure[];
  readonly fieldErrors: Readonly<Record<string, string>>;

  constructor(status: number, body: string) {
    const { detail, failed, code, fields, errors } = errorDetail(status, body);
    super(code === 'still_referenced' ? STILL_REFERENCED : detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.failed = failed;
    this.code = code;
    this.fields = fields;
    this.errors = errors;
    const problem = code === null ? undefined : FIELD_PROBLEMS[code];
    this.fieldErrors = Object.fromEntries(problem === undefined ? [] : fields.map((field) => [field, problem]));
  }
}

const PRECONDITION_FAILED = 412;

const StaleBodySchema = z.object({ current: JsonSchema.optional() });

/**
 * The row changed on the server since the caller read it (412), so the write was refused.
 * `current` is the row as it is now, when the server sent it; null when it didn't, so the caller
 * refetches (and a 404 then means the row is gone).
 */
export class StaleWriteError extends ApiError {
  readonly current: JsonValue | null;

  constructor(body: string) {
    super(PRECONDITION_FAILED, body);
    this.name = 'StaleWriteError';
    let current: JsonValue | null = null;
    try {
      current = StaleBodySchema.parse(JSON.parse(body)).current ?? null;
    } catch {
      // No usable body: the caller refetches.
    }
    this.current = current;
  }
}

const PAYMENT_REQUIRED = 402;
const UNAUTHORIZED = 401;
const BAD_REQUEST = 400;
const UNPROCESSABLE = 422;
/** Query keys that fix the order or position of a list, which keyset paging refuses. */
const OFFSET_ONLY_PARAMS = ['offset', 'page', 'sort_by', 'sort_order'];

/**
 * The server refused a list's cursor: a 422 naming `['query', 'cursor']`, or a 400 (a server from
 * before validation answered 422, or one that doesn't know the parameter).
 */
function refusesCursor(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  return (
    error.status === BAD_REQUEST ||
    (error.status === UNPROCESSABLE && error.errors.some(({ loc }) => loc[0] === 'query' && loc[1] === 'cursor'))
  );
}

const PaymentRequiredBodySchema = z.object({
  detail: z.object({
    feature: z.string().optional(),
    limit: z.string().optional(),
    allowed: z.number().int().nullable().optional(),
    upgrade_to: z.array(z.string()),
  }),
});

/**
 * The user's plan does not cover what was asked (402): `feature` it lacks, or `limit` it would
 * pass (`allowed` being the plan's count), and `upgradeTo`, the plans that would, cheapest first.
 * A 402 without that body (e.g. a lapsed subscription refused at sign-in) has none of them.
 */
export class PaymentRequiredError extends ApiError {
  readonly feature: string | null;
  readonly limit: string | null;
  readonly allowed: number | null;
  readonly upgradeTo: readonly string[];

  constructor(body: string) {
    let parsed: z.infer<typeof PaymentRequiredBodySchema>['detail'] | null = null;
    try {
      const result = PaymentRequiredBodySchema.safeParse(JSON.parse(body));
      parsed = result.success ? result.data.detail : null;
    } catch {
      // Not JSON: a plain refusal.
    }
    super(PAYMENT_REQUIRED, parsed === null ? body : JSON.stringify({ detail: describeRefusal(parsed) }));
    this.name = 'PaymentRequiredError';
    this.feature = parsed?.feature ?? null;
    this.limit = parsed?.limit ?? null;
    this.allowed = parsed?.allowed ?? null;
    this.upgradeTo = parsed?.upgrade_to ?? [];
  }
}

/** A 402's message for the user: what is not covered, and what would cover it. */
function describeRefusal(detail: z.infer<typeof PaymentRequiredBodySchema>['detail']): string {
  const what =
    detail.feature === undefined
      ? `Your plan allows ${String(detail.allowed ?? 0)} ${(detail.limit ?? 'of these').replaceAll('_', ' ')}`
      : `Your plan does not include ${detail.feature.replaceAll('_', ' ')}`;
  return detail.upgrade_to.length === 0 ? `${what}.` : `${what}; upgrade to ${detail.upgrade_to.join(' or ')}.`;
}

// A row's version and its If-Match value come from @zephyrex/auth, so both clients guard alike.
export { etagOf, type Versioned };

/** How many rows `list` asks for per page. */
export const LIST_PAGE_SIZE = 100;

/**
 * The most rows `list` reads unless the caller names its own `maxRows`. Offset pages cost more the
 * deeper they go (the server rescans every earlier row), so an unbounded list of a large table can
 * take minutes: 2,400 rows took 25 requests and about 20 s for the last page on rpg-ai dev.
 */
export const LIST_MAX_ROWS = 1000;

/**
 * How a read is sent. `signal` cancels it: the request (and any wait before a retry) stops, and the
 * call rejects with the signal's AbortError, never an ApiError (see `isAbortError`).
 */
export interface ReadOptions {
  signal?: AbortSignal;
  /**
   * Also read soft-deleted rows, each with `deleted_at` (ROOT only: anyone else gets a 403). Sent as
   * `?include_deleted=true` only when true. Without it the server leaves `deleted_at` out entirely,
   * so a schema that reads it marks it optional.
   */
  includeDeleted?: boolean;
}

/** How `list` reads: `maxRows` bounds it (`Infinity` reads every row; use that only on small tables). */
export interface ListOptions extends ReadOptions {
  maxRows?: number;
}

const ListPageSchema = z.looseObject({
  pagination: z.looseObject({ has_more: z.boolean(), next_cursor: z.string().nullish() }).optional(),
});

/** Retry-After as milliseconds: delta-seconds or an HTTP date, else the base backoff. */
export function parseRetryAfter(res: Response): number {
  return readRetryAfter(res) ?? BASE_BACKOFF_MS;
}

/** A request cancelled through its AbortSignal: not a failure to report, only a call that stopped. */
export function isAbortError<E>(error: E): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

/**
 * Fetch under the shared 429 rule (lib/api/rateLimit): a read is never retried here, a write once
 * when the server asks for 2 s or less. A 429 that stands fails with RateLimitError and its wait,
 * for the page's LoadProblem (a read) or the rate-limit banner (a write) to honour.
 */
async function fetchUnderRateLimit(input: string, init: RequestInit & { method: string }): Promise<Response> {
  const res = await sendWithShortRateLimitRetry(init.method, async () => fetch(input, init), init.signal);
  if (res.status === TOO_MANY_REQUESTS) {
    throw new RateLimitError(parseRetryAfter(res), await res.text());
  }
  return res;
}

/**
 * Calls the Zephyrex API as the signed-in user. The session is the server's HttpOnly cookie, sent
 * because the API is on the app's own origin (`baseUrl` '' or '/api' behind the app's proxy); writes
 * carry the CSRF token. No token is ever read or sent by script.
 */
export class ZephyrexClient {
  private readonly baseUrl: string;

  constructor(config: ZephyrexClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
  }

  /** Send a request, guarded by `seen`'s version when given; a bodiless answer (204) is `null`. */
  private async request(url: string, init: RequestInit & { method: string }, seen?: Versioned): Promise<JsonValue> {
    // The session this request carries: a 401 ends that one, and the server clears its cookies.
    const sentAs = sessionIdentity();
    const res = await fetchUnderRateLimit(url, {
      ...init,
      credentials: SESSION_CREDENTIALS,
      headers: {
        'Content-Type': 'application/json',
        ...csrfHeaders(init.method),
        ...(seen === undefined ? {} : { 'If-Match': etagOf(seen) }),
      },
    });
    if (res.status === PRECONDITION_FAILED) {
      throw new StaleWriteError(await res.text());
    }
    if (res.status === UNAUTHORIZED) {
      const body = await res.text();
      // A step-up keeps the session; any other 401 ended it, and the page is told (sessionEnd).
      throw answerUnauthorized(body, sentAs) ?? new ApiError(res.status, body);
    }
    if (res.status === PAYMENT_REQUIRED) {
      throw new PaymentRequiredError(await res.text());
    }
    if (!res.ok) {
      throw new ApiError(res.status, await res.text());
    }
    if (res.status === NO_CONTENT) {
      return null;
    }
    return JsonSchema.parse(await res.json());
  }

  private withBody(method: string, body: JsonBody | undefined): RequestInit & { method: string } {
    return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
  }

  /**
   * Where `path` is on the API, with `params` as its query. Also the address for a plain link, such
   * as a download, which the browser sends with the session cookie like any request here.
   */
  url(path: string, params?: Record<string, string>): string {
    const query = new URLSearchParams(params).toString();
    return `${this.baseUrl}${path}${query === '' ? '' : `?${query}`}`;
  }

  async get(
    path: string,
    params?: Record<string, string>,
    { signal, includeDeleted }: ReadOptions = {},
  ): Promise<JsonValue> {
    const query = includeDeleted === true ? { ...params, include_deleted: 'true' } : params;
    return this.request(this.url(path, query), { method: 'GET', ...(signal === undefined ? {} : { signal }) });
  }

  async post(path: string, body?: JsonBody): Promise<JsonValue> {
    return this.request(this.url(path), this.withBody('POST', body));
  }

  // Every change to an existing row names the row as the caller last read it (`seen`), and is sent
  // only if the server's row is still that version: else StaleWriteError, never a silent overwrite.

  async put(path: string, body: JsonBody, seen: Versioned): Promise<JsonValue> {
    return this.request(this.url(path), this.withBody('PUT', body), seen);
  }

  async patch(path: string, body: JsonBody, seen: Versioned): Promise<JsonValue> {
    return this.request(this.url(path), this.withBody('PATCH', body), seen);
  }

  /**
   * An action sent as a POST that changes an existing row (a typed model's update or delete, a
   * document's submit): guarded by `seen`'s version like any other change.
   */
  async postGuarded(path: string, body: JsonBody, seen: Versioned): Promise<JsonValue> {
    return this.request(this.url(path), this.withBody('POST', body), seen);
  }

  async delete(path: string, seen: Versioned): Promise<JsonValue> {
    return this.request(this.url(path), { method: 'DELETE' }, seen);
  }

  /**
   * The rows of a paginated list route (`{ <key>: [...], pagination: { has_more } }`), page after
   * page until the server says there are no more or `maxRows` (default `LIST_MAX_ROWS`) are read;
   * hitting the bound is a dev warning, since the caller should filter instead.
   *
   * Pages are read by keyset (`cursor=`, then each page's `pagination.next_cursor`, echoed as given,
   * never built or parsed), so a deep page costs what the first does; rows then come in id order.
   * A query that sets its own order or position (`sort_by`, `sort_order`, `offset`, `page`) is read
   * by `offset`/`limit` instead, and so is a server that refuses the cursor on the first page (422
   * naming `['query', 'cursor']`, or 400) or gives none. `params` is the rest of each page's query.
   */
  async list<T>(
    path: string,
    key: string,
    itemSchema: z.ZodType<T>,
    params: Record<string, string> = {},
    { maxRows = LIST_MAX_ROWS, signal, includeDeleted }: ListOptions = {},
  ): Promise<T[]> {
    const cancel: ReadOptions = {
      ...(signal === undefined ? {} : { signal }),
      ...(includeDeleted === true ? { includeDeleted } : {}),
    };
    // An offset page advances by what was asked for, as the server counts it, not by what came back.
    const from = async (cursor: string | null, offset: number, read: number): Promise<T[]> => {
      const limit = Math.min(LIST_PAGE_SIZE, maxRows - read);
      const position: Record<string, string> = cursor === null ? { offset: String(offset) } : { cursor };
      const page = ListPageSchema.parse(await this.get(path, { ...params, ...position, limit: String(limit) }, cancel));
      const items = z
        .array(itemSchema)
        .parse(new Map(Object.entries(page)).get(key))
        .slice(0, maxRows - read);
      const got = read + items.length;
      if (page.pagination?.has_more !== true || items.length === 0) {
        return items;
      }
      if (got >= maxRows) {
        devWarning(
          `list ${path} stopped at maxRows ${String(maxRows)} with more rows on the server: filter it, or pass a larger maxRows`,
        );
        return items;
      }
      return [...items, ...(await from(page.pagination.next_cursor ?? null, offset + limit, got))];
    };
    if (OFFSET_ONLY_PARAMS.some((name) => Object.hasOwn(params, name))) {
      return from(null, 0, 0);
    }
    try {
      return await from('', 0, 0);
    } catch (error) {
      if (refusesCursor(error)) {
        return from(null, 0, 0);
      }
      throw error;
    }
  }
}
