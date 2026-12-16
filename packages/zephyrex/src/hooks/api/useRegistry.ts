// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SWRResponse } from 'swr';
import { useApi } from './useApi';
import { RegistryApi, type Ability, type Extension, type Rotation, type RotationProviderInstance } from '@/lib/api/registry';
import type { Page } from '@/lib/api/types';

// Each call builds its RegistryApi on the client useApi passes, which is the shared client as it is
// configured now: one kept from the first render would miss a later configureApiClient (the
// deprecation listener useDeprecations adds after mount).

/** A registry list's options. */
export interface RegistryListOptions {
  /** Also read soft-deleted rows, each with `deleted_at`. ROOT only: anyone else gets a 403. */
  readonly includeDeleted?: boolean;
}

/** A registry list as the hooks below read it. */
type RegistryRead<T> = SWRResponse<Page<T>, Error, undefined>;

const deletedQuery = (includeDeleted: boolean | undefined): { includeDeleted?: true } =>
  includeDeleted === true ? { includeDeleted } : {};

export const useExtensions = (): RegistryRead<Extension> =>
  useApi<Page<Extension>>('v1/extension', async (client) => new RegistryApi(client).listExtensions());

export const useAbilities = (): RegistryRead<Ability> =>
  useApi<Page<Ability>>('v1/ability', async (client) => new RegistryApi(client).listAbilities());

export const useRotations = ({ includeDeleted }: RegistryListOptions = {}): RegistryRead<Rotation> =>
  useApi<Page<Rotation>>(includeDeleted === true ? ['v1/rotation', 'deleted'] : 'v1/rotation', async (client) =>
    new RegistryApi(client).listRotations(deletedQuery(includeDeleted)),
  );

export const useRotationProviderInstances = ({
  includeDeleted,
}: RegistryListOptions = {}): RegistryRead<RotationProviderInstance> =>
  useApi<Page<RotationProviderInstance>>(
    includeDeleted === true ? ['v1/rotation_provider_instance', 'deleted'] : 'v1/rotation_provider_instance',
    async (client) => new RegistryApi(client).listRotationProviderInstances(deletedQuery(includeDeleted)),
  );
