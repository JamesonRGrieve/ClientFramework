// SPDX-License-Identifier: AGPL-3.0-or-later
import { csrfHeaders, SESSION_CREDENTIALS } from '@zephyrex/auth';
import { parseErrorResponse } from './errors';
import { extractCorrelationId, mintTraceparent, parseDeprecation, parseRateLimit } from './headers';
import { HTTP_STATUS } from './httpStatus';
import { sendWithShortRateLimitRetry } from './rateLimit';
import { stepUpRefusal } from './stepUp';
import type { ApiResponse, DeprecationInfo, HttpMethod, Page, RateLimitInfo, SearchCriteria, SearchQuery } from './types';

const NO_CONTENT = 204;
const STATUS_OK = 200;
const STATUS_ACCEPTED = 202;
const CONTENT_TYPE = 'content-type';
const JSON_TYPE = 'application/json';

export type AuthHeaderProvider = () => string | undefined | Promise<string | undefined>;
export type DeprecationListener = (info: DeprecationInfo) => void;
export type RateLimitListener = (info: RateLimitInfo) => void;
/** A request body: anything JSON.stringify writes as JSON. */
export type RequestBody = object | string | number | boolean | null;

export interface ApiClientOptions {
  baseUrl?: string;
  authHeader?: AuthHeaderProvider;
  onDeprecation?: DeprecationListener;
  onRateLimit?: RateLimitListener;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  /**
   * Also answer soft-deleted rows, each with `deleted_at` (ROOT only: anyone else gets a 403). Sent
   * as `?include_deleted=true` only when true, on a search too, where it is a query parameter.
   */
  includeDeleted?: boolean;
}

const buildQuery = (query?: RequestOptions['query']): string => {
  if (!query) {
    return '';
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) {
      continue;
    }
    params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
};

/**
 * Typed REST client for the ServerFramework base install. Cross-cutting:
 *   - mints W3C traceparent for correlation
 *   - surfaces Deprecation/Sunset headers via onDeprecation
 *   - surfaces 429 + Retry-After via onRateLimit and ApiError.retryAfter; retries a write once after a
 *     Retry-After of 2 s or less, and never a read (the same rule as ZephyrexClient: lib/api/rateLimit)
 *   - decodes FastAPI-style {detail, code} error envelopes
 *
 * It reads, creates and runs actions; it does not change existing rows. Those writes go through
 * ZephyrexClient, which guards each one with the row's version (If-Match).
 *
 * In the browser it rides the server's HttpOnly session cookie on the app's own origin (`baseUrl`
 * '' or '/api'), sending the CSRF token on writes. Outside a browser, pass `authHeader` to send an
 * API key instead.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly authHeader: AuthHeaderProvider | undefined;
  private readonly onDeprecation: DeprecationListener | undefined;
  private readonly onRateLimit: RateLimitListener | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.authHeader = options.authHeader;
    this.onDeprecation = options.onDeprecation;
    this.onRateLimit = options.onRateLimit;
    this.fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
  }

  async request<T>(
    method: HttpMethod,
    path: string,
    body?: RequestBody,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    const query = options.includeDeleted === true ? { ...options.query, include_deleted: true } : options.query;
    const url = `${this.baseUrl}${path}${buildQuery(query)}`;
    const init: RequestInit = {
      method,
      headers: await this.headersFor(method, body !== undefined, options.headers),
      body: body === undefined ? null : JSON.stringify(body),
      signal: options.signal ?? null,
      credentials: SESSION_CREDENTIALS,
    };
    // The shared 429 rule: a read is never retried here, a write once after a Retry-After of 2 s or less.
    const response = await sendWithShortRateLimitRetry(method, async () => this.fetchImpl(url, init), init.signal);

    const correlationId = extractCorrelationId(response.headers);
    const deprecation = parseDeprecation(response.headers, path);
    if (deprecation !== undefined) {
      this.onDeprecation?.(deprecation);
    }
    const rateLimit = parseRateLimit(response.headers);
    if (rateLimit !== undefined) {
      this.onRateLimit?.(rateLimit);
    }

    if (response.status === HTTP_STATUS.UNAUTHORIZED) {
      // A step-up refusal is not an ended session: it has a type of its own (see StepUpRequiredError).
      const stepUp = stepUpRefusal(await response.clone().text());
      if (stepUp !== null) {
        throw stepUp;
      }
    }
    if (!response.ok) {
      throw await parseErrorResponse(response, correlationId);
    }

    const data = await this.decodeBody<T>(response);
    return {
      data,
      status: response.status,
      headers: response.headers,
      ...(correlationId === undefined ? {} : { correlationId }),
      ...(deprecation === undefined ? {} : { deprecation }),
    };
  }

  /** The caller's headers, with JSON accepted (and sent, with a body), a trace, CSRF and any auth. */
  private async headersFor(method: HttpMethod, withBody: boolean, given?: Record<string, string>): Promise<Headers> {
    const headers = new Headers(given);
    const setDefault = (name: string, value: string): void => {
      if (!headers.has(name)) {
        headers.set(name, value);
      }
    };
    setDefault('accept', JSON_TYPE);
    if (withBody) {
      setDefault(CONTENT_TYPE, JSON_TYPE);
    }
    setDefault('traceparent', mintTraceparent());
    for (const [name, value] of Object.entries(csrfHeaders(method))) {
      headers.set(name, value);
    }
    const auth = await this.authHeader?.();
    if (auth !== undefined && auth !== '') {
      setDefault('authorization', auth);
    }
    return headers;
  }

  private async decodeBody<T>(response: Response): Promise<T> {
    if (response.status === NO_CONTENT) {
      return undefined as T;
    }
    const contentType = response.headers.get(CONTENT_TYPE) ?? '';
    if (contentType.includes(JSON_TYPE)) {
      return (await response.json()) as T;
    }
    const text = await response.text();
    // An empty body reads as no data.
    return (text === '' ? undefined : text) as T;
  }

  async get<T>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('GET', path, undefined, options);
  }

  async post<T>(path: string, body?: RequestBody, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, body, options);
  }

  async list<T>(resource: string, options?: RequestOptions): Promise<ApiResponse<Page<T>>> {
    return this.get<Page<T>>(`/v1/${resource}`, options);
  }

  /**
   * POSTs `criteria` wrapped in the resource's key, `{ [resource]: criteria }`, to its search route,
   * with paging and order (`query`) in the query string, as the generated SDKs do.
   */
  async search<T>(
    resource: string,
    criteria: SearchCriteria,
    query?: SearchQuery,
    options: RequestOptions = {},
  ): Promise<ApiResponse<Page<T>>> {
    return this.post<Page<T>>(
      `/v1/${resource}/search`,
      { [resource]: criteria },
      {
        ...options,
        query: { ...options.query, ...query },
      },
    );
  }

  async read<T>(resource: string, id: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.get<T>(`/v1/${resource}/${encodeURIComponent(id)}`, options);
  }

  async create<T>(resource: string, body: RequestBody): Promise<ApiResponse<T>> {
    return this.post<T>(`/v1/${resource}`, body);
  }
}

let singleton: ApiClient | undefined;
let configured: ApiClientOptions = {};

export function getApiClient(): ApiClient {
  singleton ??= new ApiClient(configured);
  return singleton;
}

/** Set options on the shared client, keeping any set before (the app's base URL, a listener). */
export function configureApiClient(options: ApiClientOptions): ApiClient {
  configured = { ...configured, ...options };
  singleton = new ApiClient(configured);
  return singleton;
}

export const ACCEPTED = STATUS_ACCEPTED;
export const OK = STATUS_OK;
