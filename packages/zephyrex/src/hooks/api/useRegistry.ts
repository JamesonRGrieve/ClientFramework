// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SWRResponse } from 'swr';
import { useApi } from './useApi';
import { RegistryApi, type Ability, type Extension, type Rotation, type RotationProviderInstance } from '@/lib/api/registry';
import type { Page } from '@/lib/api/types';

// Each call builds its RegistryApi on the client useApi passes, which is the shared client as it is
// configured now: one kept from the first render would miss a later configureApiClient (the
// deprecation listener useDeprecations adds after mount).

export const useExtensions = (): SWRResponse<Page<Extension>> =>
  useApi<Page<Extension>>('v1/extension', async (client) => new RegistryApi(client).listExtensions());

export const useAbilities = (): SWRResponse<Page<Ability>> =>
  useApi<Page<Ability>>('v1/ability', async (client) => new RegistryApi(client).listAbilities());

export const useRotations = (): SWRResponse<Page<Rotation>> =>
  useApi<Page<Rotation>>('v1/rotation', async (client) => new RegistryApi(client).listRotations());

export const useRotationProviderInstances = (): SWRResponse<Page<RotationProviderInstance>> =>
  useApi<Page<RotationProviderInstance>>('v1/rotation_provider_instance', async (client) =>
    new RegistryApi(client).listRotationProviderInstances(),
  );
