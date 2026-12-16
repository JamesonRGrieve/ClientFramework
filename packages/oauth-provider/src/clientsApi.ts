// SPDX-License-Identifier: AGPL-3.0-or-later
// The server's oauth_provider as a developer meets it: the OAuth clients (apps) they registered, each
// secret shown exactly once (on registering, and on each rotation), and, for the operator (ROOT), the
// rotation of the ID-token signing keys.
import type { SWRResponse } from 'swr';
import { ApiError, useClient, useList, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const CLIENTS_ENDPOINT = '/v1/oauth2/clients';
export const KEYS_ROTATE_ENDPOINT = '/v1/oauth2/keys/rotate';
export const DISCOVERY_ENDPOINT = '/.well-known/openid-configuration';

/** The server's caps on a registration (BLL_OAuthProvider). */
export const MAX_CLIENT_NAME = 200;
export const MAX_REDIRECT_URIS = 20;

export const APPLICATION_TYPES = ['web', 'native'] as const;
export type ApplicationType = (typeof APPLICATION_TYPES)[number];

const optionalText = z.string().nullable().optional();

/** A registered client as the server shows it: never its secret, which it keeps only as a digest. */
export const OauthClientSchema = z.object({
  id: z.string(),
  user_id: optionalText,
  name: z.string(),
  client_id: z.string(),
  is_confidential: z.boolean(),
  application_type: z.string(),
  token_endpoint_auth_method: z.string(),
  /** A JSON array of URIs, as the server stores it. */
  redirect_uris: z.string(),
  /** Space-delimited. */
  allowed_scopes: z.string(),
  resource_uri: optionalText,
  id_token_signed_response_alg: z.string(),
  is_enabled: z.boolean(),
  // The row's version, sent back verbatim as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type OauthClient = z.infer<typeof OauthClientSchema>;

/** What registering answers, once: the client and, for a confidential one, its secret. */
export const ClientRegisteredSchema = z.object({
  id: z.string(),
  client_id: z.string(),
  client_secret: z.string().nullable(),
  name: z.string(),
  is_confidential: z.boolean(),
  application_type: z.string(),
  token_endpoint_auth_method: z.string(),
  redirect_uris: z.array(z.string()),
  allowed_scopes: z.array(z.string()),
  resource_uri: z.string().nullable(),
  id_token_signed_response_alg: z.string(),
});
export type ClientRegistered = z.infer<typeof ClientRegisteredSchema>;

/** A rotated secret, shown once: the old one stopped working. */
export const ClientSecretRotatedSchema = z.object({ client_id: z.string(), client_secret: z.string() });
export type ClientSecretRotated = z.infer<typeof ClientSecretRotatedSchema>;

/** The signing keys' ids after a rotation (the new active key first). */
export const RotatedKeysSchema = z.object({ kids: z.array(z.string()) });

/** What a new client is registered with (the server's ClientRegistration). A type: it is sent as a JSON body. */
export type NewClient = {
  name: string;
  redirect_uris: string[];
  is_confidential: boolean;
  application_type: ApplicationType;
  allowed_scopes: string[];
};

/** What a change to a client may send (the server's Update): its name, redirect URIs, scopes, and whether it works. */
export type ClientChanges = Partial<Pick<OauthClient, 'name' | 'redirect_uris' | 'allowed_scopes' | 'is_enabled'>>;

const DiscoverySchema = z.object({ scopes_supported: z.array(z.string()).default([]) });

const clientPath = (id: string): string => `${CLIENTS_ENDPOINT}/${encodeURIComponent(id)}`;

/** A client's redirect URIs as a list; none when the stored value won't parse. */
export function redirectUrisOf(client: OauthClient): string[] {
  try {
    return z.array(z.string()).parse(JSON.parse(client.redirect_uris));
  } catch {
    return [];
  }
}

/** The clients the user registered (every client, for the operator). */
export function useOauthClients(): SWRResponse<OauthClient[], Error, undefined> {
  return useList(CLIENTS_ENDPOINT, 'oauth_clients', OauthClientSchema);
}

/** The scopes a client may ask for, as the server's discovery document lists them. */
export function useSupportedScopes(): SWRResponse<string[], Error, undefined> {
  const client = useClient();
  return useTypedSWR<string[]>(
    useProtectedKey(DISCOVERY_ENDPOINT),
    async () => DiscoverySchema.parse(await client.get(DISCOVERY_ENDPOINT)).scopes_supported,
  );
}

/** Registers a client the user owns: the answer carries its secret, which is never shown again. */
export async function registerClient(client: ZephyrexClient, registration: NewClient): Promise<ClientRegistered> {
  return ClientRegisteredSchema.parse(await client.post(`${CLIENTS_ENDPOINT}/register`, registration));
}

/** A new secret for a confidential client, guarded by the client as loaded; the old secret stops working. */
export async function rotateClientSecret(client: ZephyrexClient, seen: OauthClient): Promise<ClientSecretRotated> {
  return ClientSecretRotatedSchema.parse(await client.postGuarded(`${clientPath(seen.id)}/secret`, {}, seen));
}

/** Changes a client, guarded by it as loaded. Turning it off revokes every token it holds. */
export async function updateClient(client: ZephyrexClient, seen: OauthClient, changes: ClientChanges): Promise<OauthClient> {
  const answer = await client.put(clientPath(seen.id), { oauth_client: changes }, seen);
  return z.object({ oauth_client: OauthClientSchema }).parse(answer).oauth_client;
}

/** Deletes a client, guarded by it as loaded, revoking every token it holds. */
export async function deleteClient(client: ZephyrexClient, seen: OauthClient): Promise<void> {
  await client.delete(clientPath(seen.id), seen);
}

/** Rotates the ID-token signing keys (the operator only): the keys' ids after it. */
export async function rotateSigningKeys(client: ZephyrexClient): Promise<string[]> {
  return RotatedKeysSchema.parse(await client.post(KEYS_ROTATE_ENDPOINT, {})).kids;
}

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;

/** Why a client write failed, in plain words; the server's own reason for a refused registration. */
export function clientProblem<E>(error: E, fallback: string): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : fallback;
  }
  switch (error.status) {
    case HTTP_BAD_REQUEST:
    case HTTP_CONFLICT: {
      return error.detail;
    }
    case HTTP_FORBIDDEN: {
      return 'Only the client’s owner, or the operator, can do that.';
    }
    case HTTP_TOO_MANY: {
      return 'Too many requests from here. Wait a minute, then try again.';
    }
    default: {
      return error.message;
    }
  }
}
