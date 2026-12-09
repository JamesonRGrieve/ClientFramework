// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';
import type { ApiClient } from './client';
import { ApiError } from './errors';
import { HTTP_STATUS } from './httpStatus';
import type { ApiResponse, HealthResponse, ReadinessResponse } from './types';

/** The liveness probe, status only (503 on shutdown). Public, served at the app's origin by an exact proxy. */
const LIVENESS_PATH = '/healthz';
/**
 * Readiness with its problems, which name internal providers: the server's root (or system) route
 * under the API's own prefix, so the app's /v1 proxy forwards it and the server refuses anyone else
 * (401 or 403). A server without the route answers 404. It allows 60 requests a minute per user.
 * /readyz is no longer proxied publicly, and says only ready or not.
 */
const READINESS_PATH = '/v1/health/readiness';

/** A not-ready server's 503: `{detail: {status: 'not_ready', problems: [...]}}`, read from the refusal. */
const NotReadySchema = z.object({ status: z.literal('not_ready'), problems: z.array(z.string()) });

export const fetchLiveness = async (client: ApiClient): Promise<ApiResponse<HealthResponse>> => client.get(LIVENESS_PATH);

/**
 * Readiness, ready or not. A not-ready server answers 503 with its problems: that is an answer to
 * show, not a failed read, so it comes back as data. Any other refusal (404, 401, 403) is thrown.
 */
export const fetchReadiness = async (client: ApiClient): Promise<ApiResponse<ReadinessResponse>> => {
  try {
    return await client.get<ReadinessResponse>(READINESS_PATH);
  } catch (error) {
    if (error instanceof ApiError && error.status === HTTP_STATUS.SERVICE_UNAVAILABLE) {
      const notReady = NotReadySchema.safeParse(error.detail);
      if (notReady.success) {
        return { data: notReady.data, status: error.status, headers: new Headers() };
      }
    }
    throw error;
  }
};
