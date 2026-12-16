// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SWRConfiguration, SWRResponse } from 'swr';
import { useApi } from './useApi';
import { fetchLiveness, fetchReadiness } from '@/lib/api/health';
import type { HealthResponse, ReadinessResponse } from '@/lib/api/types';

const HEALTH_REFRESH_MS = 10_000;
const READINESS_REFRESH_MS = 15_000;

const healthConfig: SWRConfiguration<HealthResponse, Error> = {
  refreshInterval: HEALTH_REFRESH_MS,
  revalidateOnFocus: false,
};

/** Liveness is for anyone, signed in or not: a status page asks it without a session. */
const PUBLIC = { public: true } as const;

const readinessConfig: SWRConfiguration<ReadinessResponse, Error> = {
  refreshInterval: READINESS_REFRESH_MS,
  revalidateOnFocus: false,
};

export const useLiveness = (): SWRResponse<HealthResponse, Error, undefined> =>
  useApi<HealthResponse>('healthz', fetchLiveness, healthConfig, PUBLIC);
/**
 * Readiness is the server's root-only route, so it waits for a session like any protected read, and
 * a page mounts it only for ROOT. Every 15 s: 4 a minute, well inside
 * the route's 60 a minute.
 */
export const useReadiness = (): SWRResponse<ReadinessResponse, Error, undefined> =>
  useApi<ReadinessResponse>('v1/health/readiness', fetchReadiness, readinessConfig);
