// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SWRConfiguration, SWRResponse } from 'swr';
import { useApi } from './useApi';
import { fetchHealth, fetchLiveness, fetchReadiness } from '@/lib/api/health';
import type { HealthResponse, ReadinessResponse } from '@/lib/api/types';

const HEALTH_REFRESH_MS = 10_000;
const READINESS_REFRESH_MS = 15_000;

const healthConfig: SWRConfiguration<HealthResponse> = {
  refreshInterval: HEALTH_REFRESH_MS,
  revalidateOnFocus: false,
};

/** Health is for anyone, signed in or not: a status page asks it without a session. */
const PUBLIC = { public: true } as const;

const readinessConfig: SWRConfiguration<ReadinessResponse> = {
  refreshInterval: READINESS_REFRESH_MS,
  revalidateOnFocus: false,
};

export const useHealth = (): SWRResponse<HealthResponse> =>
  useApi<HealthResponse>('health', fetchHealth, healthConfig, PUBLIC);
export const useLiveness = (): SWRResponse<HealthResponse> =>
  useApi<HealthResponse>('healthz', fetchLiveness, healthConfig, PUBLIC);
export const useReadiness = (): SWRResponse<ReadinessResponse> =>
  useApi<ReadinessResponse>('readyz', fetchReadiness, readinessConfig, PUBLIC);
