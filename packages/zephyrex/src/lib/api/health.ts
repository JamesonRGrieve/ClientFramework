// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ApiClient } from './client';
import type { ApiResponse, HealthResponse, ReadinessResponse } from './types';

/** The health detail, under the API's own prefix so the app's /v1 proxy forwards it. */
const HEALTH_PATH = '/v1/health';
/** The liveness probe: 503 on shutdown. Served at the app's origin by an exact proxy. */
const LIVENESS_PATH = '/healthz';
/** The readiness probe, with critical-provider hysteresis. Served at the app's origin by an exact proxy. */
const READINESS_PATH = '/readyz';

/**
 * The server's health detail. With the template's baseUrl '' every path is the app's own, and only
 * what the app proxies reaches the server: /v1 does; the old /health never did, so it read Next's
 * own answer. A server that does not serve the detail answers 404: an ApiError whose isNotFound().
 */
export const fetchHealth = async (client: ApiClient): Promise<ApiResponse<HealthResponse>> => client.get(HEALTH_PATH);

export const fetchLiveness = async (client: ApiClient): Promise<ApiResponse<HealthResponse>> =>
  client.get(LIVENESS_PATH);

export const fetchReadiness = async (client: ApiClient): Promise<ApiResponse<ReadinessResponse>> =>
  client.get(READINESS_PATH);
