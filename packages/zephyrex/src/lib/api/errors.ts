// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';
import { HTTP_STATUS, isServerErrorStatus } from './httpStatus';
import type { ApiEnvelopeError } from './types';

const DECIMAL_RADIX = 10;

/**
 * The error envelope, as far as the server sent one. A refused write's detail is an object with
 * its message, code and the columns it names; some refusals (include_deleted's 403) send the
 * message alone as the whole body, a bare JSON string.
 */
const ErrorBodySchema = z.union([
  z.string(),
  z.object({
    detail: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
    code: z.string().optional(),
  }),
]);

/**
 * What a refusal's detail object says, read leniently: a refused write's message, code and columns,
 * or a refused filter's `error` (an operator its field doesn't take, a value outside its choices).
 */
const RefusalSchema = z.object({
  message: z.string().optional(),
  error: z.string().optional(),
  code: z.string().optional(),
  fields: z.array(z.string()).optional(),
});

export class ApiError extends Error {
  readonly status: number;
  /** The server's code: the envelope's, else its detail's (a refused write's `conflict`, `missing_field` …). */
  readonly code?: string | undefined;
  readonly detail: ApiEnvelopeError['detail'];
  /** The columns a refused write names, when the database said. */
  readonly fields: readonly string[];
  readonly correlationId?: string | undefined;
  readonly retryAfter?: number | undefined;

  constructor(opts: {
    status: number;
    detail: ApiEnvelopeError['detail'];
    code?: string | undefined;
    correlationId?: string | undefined;
    retryAfter?: number | undefined;
  }) {
    const refusal = typeof opts.detail === 'string' ? null : RefusalSchema.safeParse(opts.detail).data;
    const code = opts.code ?? refusal?.code;
    const message =
      typeof opts.detail === 'string' ? opts.detail : (refusal?.message ?? refusal?.error ?? code ?? `HTTP ${opts.status}`);
    super(message);
    this.name = 'ApiError';
    this.status = opts.status;
    this.detail = opts.detail;
    this.code = code;
    this.fields = refusal?.fields ?? [];
    this.correlationId = opts.correlationId;
    this.retryAfter = opts.retryAfter;
  }

  isRateLimited(): boolean {
    return this.status === HTTP_STATUS.TOO_MANY_REQUESTS;
  }

  isUnauthorized(): boolean {
    return this.status === HTTP_STATUS.UNAUTHORIZED;
  }

  isForbidden(): boolean {
    return this.status === HTTP_STATUS.FORBIDDEN;
  }

  isNotFound(): boolean {
    return this.status === HTTP_STATUS.NOT_FOUND;
  }

  isServerError(): boolean {
    return isServerErrorStatus(this.status);
  }
}

export async function parseErrorResponse(response: Response, correlationId?: string): Promise<ApiError> {
  let detail: ApiEnvelopeError['detail'] = response.statusText;
  let code: string | undefined;
  try {
    const parsed = ErrorBodySchema.safeParse(await response.clone().json());
    const body = parsed.success ? parsed.data : null;
    if (typeof body === 'string') {
      detail = body;
    } else if (body !== null) {
      detail = body.detail ?? response.statusText;
      code = body.code;
    }
  } catch {
    try {
      const text = await response.clone().text();
      if (text !== '') {
        detail = text;
      }
    } catch {
      // swallow — body may have been consumed
    }
  }
  const retryAfterRaw = response.headers.get('retry-after');
  const retryAfter =
    retryAfterRaw !== null && retryAfterRaw !== '' ? Number.parseInt(retryAfterRaw, DECIMAL_RADIX) : undefined;
  return new ApiError({
    status: response.status,
    detail,
    code,
    correlationId,
    retryAfter: Number.isFinite(retryAfter) ? retryAfter : undefined,
  });
}
