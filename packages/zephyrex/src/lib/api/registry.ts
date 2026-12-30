// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ApiClient, RequestOptions } from './client';
import type { ApiResponse, Page, SearchCriteria, SearchQuery } from './types';

/**
 * Read clients for the registry resources shipped in the base install (BLL_Providers.py,
 * BLL_Extensions.py). Each list and search answers its rows under the resource's plural
 * (`{ "abilities": [...] }`), read here into a page of `items`.
 */

export interface Extension {
  readonly id: string;
  readonly name: string;
  readonly friendly_name?: string | null;
  readonly description?: string | null;
}

export interface Ability {
  readonly id: string;
  readonly extension_id: string;
  readonly name: string;
  readonly friendly_name?: string | null;
  readonly description?: string | null;
  /** An ability about the extension itself rather than a tool. */
  readonly meta?: boolean;
}

export interface ProviderRecord {
  readonly id: string;
  readonly name: string;
  readonly friendly_name?: string | null;
}

export interface ProviderInstance {
  readonly id: string;
  readonly provider_id: string;
  readonly name: string;
  readonly model_name?: string | null;
  readonly enabled?: boolean | null;
}

export interface Rotation {
  readonly id: string;
  readonly name: string;
  readonly description?: string | null;
  /** The extension the rotation serves, or none for any. */
  readonly extension_id?: string | null;
  readonly user_id?: string | null;
  readonly team_id?: string | null;
  /** When the row was soft-deleted; present only on a read that asks for deleted rows (ROOT). */
  readonly deleted_at?: string | null;
}

export interface RotationProviderInstance {
  readonly id: string;
  readonly rotation_id: string;
  readonly provider_instance_id: string;
  /** The member this one falls back from, if any. */
  readonly parent_id?: string | null;
  /** When the row was soft-deleted; present only on a read that asks for deleted rows (ROOT). */
  readonly deleted_at?: string | null;
}

/** A list or search answer: the rows under the resource's plural. */
type Listed<T> = Readonly<Partial<Record<string, readonly T[]>>>;

/**
 * `response` with its rows, under `plural`, as a page. An answer without that key is an error, not
 * an empty page: a wrong key or route would otherwise read as "nothing there".
 */
const asPage = <T>(response: ApiResponse<Listed<T>>, path: string, plural: string): ApiResponse<Page<T>> => {
  const items = response.data[plural];
  if (items === undefined) {
    throw new Error(`The answer to ${path} has no ${plural}`);
  }
  return { ...response, data: { items } };
};

export class RegistryApi {
  constructor(private readonly client: ApiClient) {}

  private async list<T>(path: string, plural: string, options?: RequestOptions): Promise<ApiResponse<Page<T>>> {
    return asPage(await this.client.get<Listed<T>>(path, options), path, plural);
  }

  /** POSTs `criteria` under the resource's key to its search route, paging and order in the query. */
  private async search<T>(
    resource: string,
    plural: string,
    criteria: SearchCriteria,
    query?: SearchQuery,
  ): Promise<ApiResponse<Page<T>>> {
    const path = `/v1/${resource}/search`;
    return asPage(await this.client.post<Listed<T>>(path, { [resource]: criteria }, { query: { ...query } }), path, plural);
  }

  async listExtensions(): Promise<ApiResponse<Page<Extension>>> {
    return this.list<Extension>('/v1/extension', 'extensions');
  }

  async searchExtensions(criteria: SearchCriteria, query?: SearchQuery): Promise<ApiResponse<Page<Extension>>> {
    return this.search<Extension>('extension', 'extensions', criteria, query);
  }

  async listAbilities(): Promise<ApiResponse<Page<Ability>>> {
    return this.list<Ability>('/v1/ability', 'abilities');
  }

  async searchAbilities(criteria: SearchCriteria, query?: SearchQuery): Promise<ApiResponse<Page<Ability>>> {
    return this.search<Ability>('ability', 'abilities', criteria, query);
  }

  async listProviders(): Promise<ApiResponse<Page<ProviderRecord>>> {
    return this.list<ProviderRecord>('/v1/provider', 'providers');
  }

  async listProviderInstances(): Promise<ApiResponse<Page<ProviderInstance>>> {
    return this.list<ProviderInstance>('/v1/provider/instance', 'provider_instances');
  }

  async listRotations(options?: RequestOptions): Promise<ApiResponse<Page<Rotation>>> {
    return this.list<Rotation>('/v1/rotation', 'rotations', options);
  }

  async searchRotations(criteria: SearchCriteria, query?: SearchQuery): Promise<ApiResponse<Page<Rotation>>> {
    return this.search<Rotation>('rotation', 'rotations', criteria, query);
  }

  async listRotationProviderInstances(options?: RequestOptions): Promise<ApiResponse<Page<RotationProviderInstance>>> {
    return this.list<RotationProviderInstance>('/v1/rotation/provider/instance', 'rotation_provider_instances', options);
  }
}
