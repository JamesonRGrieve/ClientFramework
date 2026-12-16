// SPDX-License-Identifier: AGPL-3.0-or-later
// The server's saml_provider (this server as a SAML 2.0 identity provider), as its operator meets it:
// the service providers (SPs) it signs users in to. Only ROOT manages them; anyone else gets a 403.
import type { SWRResponse } from 'swr';
import { ApiError, etagOf, useList, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const SERVICE_PROVIDER_ENDPOINT = '/v1/saml_provider/service_provider';
/** The IdP's metadata, which an SP is configured from. */
export const METADATA_ENDPOINT = '/v1/saml_provider/metadata';

/** The server's caps on a registration (BLL_SAMLProvider). */
export const MAX_ACS_URLS = 20;
export const MAX_ENTITY_ID_LENGTH = 1024;

/** How the user is named to the SP: a pairwise id per user and SP, or their email address. */
export const NAME_ID_FORMATS = ['persistent', 'email'] as const;
export type NameIdFormat = (typeof NAME_ID_FORMATS)[number];

/** The user fields the IdP may release, and the SAML attribute each is sent as (IdP.RELEASABLE_ATTRIBUTES). */
export const RELEASABLE_ATTRIBUTES: Readonly<Record<string, string>> = {
  display_name: 'displayName',
  email: 'mail',
  first_name: 'givenName',
  last_name: 'sn',
  username: 'uid',
};

const optionalText = z.string().nullable().optional();

/** A registered SP, as the server answers it. */
export const ServiceProviderSchema = z.object({
  id: z.string(),
  name: z.string(),
  entity_id: z.string(),
  acs_urls: z.array(z.string()),
  /** The SP's X.509 certificate (PEM): verifies its signed requests, and encrypts assertions to it. */
  certificate: optionalText,
  require_signed_requests: z.boolean(),
  encrypt_assertions: z.boolean(),
  name_id_format: z.enum(NAME_ID_FORMATS),
  released_attributes: z.array(z.string()),
  allow_idp_initiated: z.boolean(),
  enabled: z.boolean(),
  // The row's version, sent back as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type ServiceProvider = z.infer<typeof ServiceProviderSchema>;

/** What a registration sends (the server's Create, and on a change its Update). A type: it is sent as a JSON body. */
export type ServiceProviderFields = {
  name: string;
  entity_id: string;
  acs_urls: string[];
  certificate: string | null;
  require_signed_requests: boolean;
  encrypt_assertions: boolean;
  name_id_format: NameIdFormat;
  released_attributes: string[];
  allow_idp_initiated: boolean;
  enabled: boolean;
};

/** A new registration's starting point: enabled, a pairwise NameID, nothing released. */
export const EMPTY_FIELDS: ServiceProviderFields = {
  name: '',
  entity_id: '',
  acs_urls: [],
  certificate: null,
  require_signed_requests: false,
  encrypt_assertions: false,
  name_id_format: 'persistent',
  released_attributes: [],
  allow_idp_initiated: false,
  enabled: true,
};

/** A registered SP's fields, for its edit form. */
export function fieldsOf(sp: ServiceProvider): ServiceProviderFields {
  return {
    name: sp.name,
    entity_id: sp.entity_id,
    acs_urls: sp.acs_urls,
    certificate: sp.certificate ?? null,
    require_signed_requests: sp.require_signed_requests,
    encrypt_assertions: sp.encrypt_assertions,
    name_id_format: sp.name_id_format,
    released_attributes: sp.released_attributes,
    allow_idp_initiated: sp.allow_idp_initiated,
    enabled: sp.enabled,
  };
}

const SINGLE = 'saml_service_provider';
const PLURAL = 'saml_service_providers';
const SingleSchema = z.object({ [SINGLE]: ServiceProviderSchema });
const PluralSchema = z.object({ [PLURAL]: z.array(ServiceProviderSchema) });

const providerPath = (id: string): string => `${SERVICE_PROVIDER_ENDPOINT}/${encodeURIComponent(id)}`;

const byName = (a: ServiceProvider, b: ServiceProvider): number => a.name.localeCompare(b.name);

/** The registered SPs, by name. */
export function useServiceProviders(): SWRResponse<ServiceProvider[], Error, undefined> {
  return useList(SERVICE_PROVIDER_ENDPOINT, PLURAL, ServiceProviderSchema, { sort: byName });
}

/** Registers an SP. */
export async function createServiceProvider(
  client: ZephyrexClient,
  fields: ServiceProviderFields,
): Promise<ServiceProvider> {
  return SingleSchema.parse(await client.post(SERVICE_PROVIDER_ENDPOINT, { [SINGLE]: fields }))[SINGLE];
}

/**
 * Changes an SP, guarded by it as loaded. A certificate sent as null clears the stored one; one left
 * out keeps it (server-framework 5d485601). Every other null is ignored.
 */
export async function updateServiceProvider(
  client: ZephyrexClient,
  seen: ServiceProvider,
  changes: Partial<ServiceProviderFields>,
): Promise<ServiceProvider> {
  return SingleSchema.parse(await client.put(providerPath(seen.id), { [SINGLE]: changes }, seen))[SINGLE];
}

/** Deletes an SP, guarded by it as loaded: it signs no one in from then on. */
export async function deleteServiceProvider(client: ZephyrexClient, seen: ServiceProvider): Promise<void> {
  await client.delete(providerPath(seen.id), seen);
}

/**
 * Turns several SPs on or off in one batch PUT, each named at the version it was loaded at
 * (`target_ids[].if_match`): one changed meanwhile refuses the whole batch (412), and nothing changes.
 */
export async function setServiceProvidersEnabled(
  client: ZephyrexClient,
  seen: readonly [ServiceProvider, ...ServiceProvider[]],
  enabled: boolean,
): Promise<ServiceProvider[]> {
  const body = { [SINGLE]: { enabled }, target_ids: seen.map((row) => ({ id: row.id, if_match: etagOf(row) })) };
  // The batch route reads each target's version from the body; the client's If-Match names the first.
  return PluralSchema.parse(await client.put(SERVICE_PROVIDER_ENDPOINT, body, seen[0]))[PLURAL];
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Why `url` cannot be an ACS URL, as the server says it (acs_url_problem): null when it can. */
export function acsUrlProblem(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `${url} is not an absolute http(s) URL`;
  }
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.hostname === '') {
    return `${url} is not an absolute http(s) URL`;
  }
  if (parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(parsed.hostname)) {
    return `${url} must use https`;
  }
  if (parsed.hash !== '' || parsed.username !== '' || parsed.password !== '') {
    return `${url} must have no fragment or credentials`;
  }
  return null;
}

/** What is wrong with a registration before it is sent, as the server would refuse it: null when nothing. */
export function fieldsProblem(fields: ServiceProviderFields): string | null {
  if (fields.name.trim() === '') {
    return 'Name the service provider.';
  }
  const entityId = fields.entity_id.trim();
  if (entityId === '' || entityId.length > MAX_ENTITY_ID_LENGTH || /\s/.test(entityId)) {
    return `The entity ID is 1 to ${String(MAX_ENTITY_ID_LENGTH)} characters, without spaces.`;
  }
  if (fields.acs_urls.length === 0 || fields.acs_urls.length > MAX_ACS_URLS) {
    return `Give 1 to ${String(MAX_ACS_URLS)} ACS URLs, one a line.`;
  }
  const badUrl = fields.acs_urls.map(acsUrlProblem).find((problem) => problem !== null);
  if (badUrl !== undefined) {
    return badUrl;
  }
  if ((fields.require_signed_requests || fields.encrypt_assertions) && (fields.certificate ?? '').trim() === '') {
    return 'Signed requests and encrypted assertions need the SP’s certificate.';
  }
  return null;
}

const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

/** Why a write failed, in plain words: the server's own reason for a registration it refused. */
export function samlProblem<E>(error: E, fallback: string): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : fallback;
  }
  switch (error.status) {
    case HTTP_FORBIDDEN: {
      return 'Only the administrator manages SAML service providers.';
    }
    case HTTP_CONFLICT:
    case HTTP_UNPROCESSABLE: {
      return error.detail;
    }
    default: {
      return error.message;
    }
  }
}
