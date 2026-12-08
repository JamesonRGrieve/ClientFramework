// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Mirrors the BASE INSTALL contract of ServerFramework (REST). See:
 *   - lib/Pydantic2FastAPI.RouterMixin (RouteType, AuthType)
 *   - logic/AbstractLogicManager.ModelMeta (Create/Update/ResponseSingle/ResponsePlural/Search)
 *   - logic/AbstractLogicManager (NumericalSearchModel/StringSearchModel/DateSearchModel/BooleanSearchModel)
 *   - endpoints/Operations (DLQ + services schema)
 *   - endpoints/EP_Outbox (tracking-id polling schema)
 */

/**
 * Reads, creates and actions only. A change to an existing row goes through ZephyrexClient, whose
 * writes are guarded by the row's version.
 */
export type HttpMethod = 'GET' | 'POST';

export interface ApiEnvelopeError {
  detail: string | Record<string, unknown>;
  code?: string;
}

export interface DeprecationInfo {
  resource: string;
  deprecation?: string;
  sunset?: string;
}

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  reset?: number;
  retryAfter?: number;
}

export interface ApiResponse<T> {
  readonly data: T;
  readonly status: number;
  readonly headers: Headers;
  readonly correlationId?: string;
  readonly deprecation?: DeprecationInfo;
}

export interface Page<T> {
  readonly items: ReadonlyArray<T>;
  readonly total?: number;
  readonly page?: number;
  readonly per_page?: number;
}

/** A value a search condition compares with: one, or a list (for `in`). */
export type SearchValue = string | number | boolean | null | ReadonlyArray<string | number>;

/**
 * One field's conditions, by operator: `{ eq: 'a' }`, `{ inc: 'pea' }`, `{ gteq: 3, lt: 9 }`. Text takes eq,
 * neq, inc, sw, ew and in; numbers eq, neq, lt, gt, lteq, gteq and in; dates eq, on, before, after
 * and in; booleans eq and in; a field with a fixed set of values eq, neq and in.
 */
export type FieldCriteria = Readonly<Record<string, SearchValue>>;

/**
 * A search's criteria, field by field. The client sends them wrapped in the resource's key,
 * `{ [resource]: criteria }`. A field the resource can't filter on, or an operator its type doesn't
 * take, is refused with a 422 naming the operators it does.
 */
export type SearchCriteria = Readonly<Record<string, FieldCriteria>>;

/** A search's paging and order, sent in the query string as a list read takes them (`limit`, `sort_by`…). */
export type SearchQuery = Readonly<Record<string, string | number | boolean | undefined>>;

/** A JSON value the server sent as it is: an operation's result, a dead letter's payload. */
type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

export interface OperationTracking {
  readonly tracking_id: string;
  readonly state: 'pending' | 'in_flight' | 'complete' | 'dlq';
  readonly result?: Json;
  readonly error?: ApiEnvelopeError;
}

export interface DlqEntry {
  readonly id: string;
  readonly extension: string;
  readonly ability: string;
  readonly error_class: string;
  readonly error_message: string;
  readonly created_at: string;
  readonly attempts: number;
  readonly payload?: Json;
}

export interface ServiceStatus {
  readonly name: string;
  readonly state: 'failed' | 'degraded' | 'healthy';
  readonly last_error?: string;
  readonly failed_at?: string;
}

/** The liveness probe's answer (`GET /healthz`): `ok` while the server runs; it answers 503 on shutdown. */
export interface HealthResponse {
  readonly status: 'ok';
}

/**
 * Readiness, with why not (`GET /v1/health/readiness`, root only): `ready` with no problems, or
 * `not_ready` with each problem as the server names it (`db_unreachable`, `provider_down:<name>` …).
 */
export interface ReadinessResponse {
  readonly status: 'ready' | 'not_ready';
  readonly problems: readonly string[];
}
