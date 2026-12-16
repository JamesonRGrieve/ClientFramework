// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SWRResponse } from 'swr';
import { useApi } from './useApi';
import { AdminApi, type DlqListQuery } from '@/lib/api/admin';
import { getApiClient } from '@/lib/api/client';
import type { ApiResponse, DlqEntry, Page, ServiceStatus } from '@/lib/api/types';

const DLQ_REFRESH_MS = 30_000;
const SERVICES_REFRESH_MS = 15_000;

// The admin API is built on the shared client as it is configured when each call is made, never
// kept from a render: a later configureApiClient (the deprecation listener) must reach it.
const admin = (): AdminApi => new AdminApi(getApiClient());

export const useDlq = (query: DlqListQuery = {}): SWRResponse<Page<DlqEntry>, Error, undefined> =>
  useApi<Page<DlqEntry>>(['admin/dlq', query], async (client) => new AdminApi(client).listDlq(query), {
    refreshInterval: DLQ_REFRESH_MS,
  });

export const useFailedServices = (): SWRResponse<ReadonlyArray<ServiceStatus>, Error, undefined> =>
  useApi<ReadonlyArray<ServiceStatus>>('admin/services', async (client) => new AdminApi(client).listServices(), {
    refreshInterval: SERVICES_REFRESH_MS,
  });

// The actions depend on nothing a render holds, so every caller gets the same stable object.
const DLQ_ACTIONS = {
  replay: async (id: string): Promise<ApiResponse<void>> => admin().replayDlq(id),
  discard: async (id: string): Promise<ApiResponse<void>> => admin().discardDlq(id),
};
const SERVICE_ACTIONS = {
  reset: async (name: string): Promise<ApiResponse<void>> => admin().resetService(name),
};

export const useDlqActions = (): typeof DLQ_ACTIONS => DLQ_ACTIONS;

export const useServiceActions = (): typeof SERVICE_ACTIONS => SERVICE_ACTIONS;
