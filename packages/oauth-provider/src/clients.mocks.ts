// SPDX-License-Identifier: AGPL-3.0-or-later
// The oauth_provider client routes over a store, answered as the server answers them, for the tests
// and the stories: registration (the secret once), secret rotation, change and delete held to the
// row's version, the operator's key rotation, and the discovery document's scopes.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { notFound, refuseStale, restTable, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  CLIENTS_ENDPOINT,
  type ClientRegistered,
  DISCOVERY_ENDPOINT,
  KEYS_ROTATE_ENDPOINT,
  type OauthClient,
  OauthClientSchema,
} from './clientsApi';

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;

export const FIXTURE_VERSION = '2026-11-02T09:00:00.000001';
export const OWNER_ID = 'user-ada';
export const WEB_APP_ID = 'oc-notes';
export const NATIVE_APP_ID = 'oc-phone';
export const WEB_CLIENT_ID = 'zxc_notes';
export const REGISTERED_SECRET = 'zxs_registered-secret';
export const ROTATED_SECRET = 'zxs_rotated-secret';
export const SUPPORTED_SCOPES = ['openid', 'profile', 'email', 'offline_access'];
export const ROTATED_KIDS = ['kid-2026-12', 'kid-2026-11'];

/** What a registration sends, as the mock reads it. */
const RegistrationSchema = z.object({
  name: z.string(),
  redirect_uris: z.array(z.string()),
  is_confidential: z.boolean(),
  application_type: z.string(),
  allowed_scopes: z.array(z.string()),
});
export type SentRegistration = z.infer<typeof RegistrationSchema>;

export interface ClientsStore {
  clients: OauthClient[];
  /** Whether the requester is the operator (ROOT): a key rotation is refused anyone else. */
  root: boolean;
  /** Every registration sent, as sent. */
  registrations: SentRegistration[];
  /** How many secrets were replaced. */
  secretsRotated: number;
}

/** What sets one fixture app apart from another. */
type AppFields = Pick<OauthClient, 'id' | 'name' | 'client_id' | 'is_confidential' | 'application_type'>;

const app = (fields: AppFields, uris: string[], scopes: string): OauthClient => ({
  ...fields,
  user_id: OWNER_ID,
  token_endpoint_auth_method: fields.is_confidential ? 'client_secret_basic' : 'none',
  redirect_uris: JSON.stringify(uris),
  allowed_scopes: scopes,
  resource_uri: null,
  id_token_signed_response_alg: 'RS256',
  is_enabled: true,
  created_at: FIXTURE_VERSION,
  updated_at: FIXTURE_VERSION,
});

/** Two apps: a web app that keeps a secret, and a public native app. */
export function clientsFixture(): ClientsStore {
  return {
    clients: [
      app(
        { id: WEB_APP_ID, name: 'Notes App', client_id: WEB_CLIENT_ID, is_confidential: true, application_type: 'web' },
        ['https://notes.example.com/callback'],
        'openid email',
      ),
      app(
        { id: NATIVE_APP_ID, name: 'Phone App', client_id: 'zxc_phone', is_confidential: false, application_type: 'native' },
        ['com.example.phone:/callback'],
        'openid offline_access',
      ),
    ],
    root: false,
    registrations: [],
    secretsRotated: 0,
  };
}

export const emptyClientsStore = (): ClientsStore => ({ ...clientsFixture(), clients: [] });

/** The client `id` in `store`; a test naming one that isn't there is a mistake in it. */
export function clientOf(store: ClientsStore, id: string): OauthClient {
  const found = store.clients.find((row) => row.id === id);
  if (found === undefined) {
    throw new Error(`No client ${id} in the fixture`);
  }
  return found;
}

/** A web client's redirect URIs use https, as the server's validate_redirect_uri holds them to. */
const insecureUri = (sent: SentRegistration): string | undefined =>
  sent.application_type === 'web' ? sent.redirect_uris.find((uri) => !uri.startsWith('https://')) : undefined;

/** The oauth_provider client routes over `store`. */
export function clientsHandlers(store: ClientsStore): RequestHandler[] {
  let registered = 0;
  return [
    http.get(`*${DISCOVERY_ENDPOINT}`, () => HttpResponse.json({ scopes_supported: SUPPORTED_SCOPES })),
    http.post(`*${KEYS_ROTATE_ENDPOINT}`, () =>
      store.root
        ? HttpResponse.json({ kids: ROTATED_KIDS })
        : HttpResponse.json({ detail: 'Only the operator rotates keys' }, { status: HTTP_FORBIDDEN }),
    ),
    http.post(`*${CLIENTS_ENDPOINT}/register`, async ({ request }) => {
      const sent = RegistrationSchema.parse(await request.json());
      store.registrations.push(sent);
      const insecure = insecureUri(sent);
      if (insecure !== undefined) {
        return HttpResponse.json({ detail: `redirect URI must use https: ${insecure}` }, { status: HTTP_BAD_REQUEST });
      }
      registered += 1;
      const row = app(
        {
          id: `oc-new-${String(registered)}`,
          name: sent.name,
          client_id: `zxc_new-${String(registered)}`,
          is_confidential: sent.is_confidential,
          application_type: sent.application_type,
        },
        sent.redirect_uris,
        sent.allowed_scopes.join(' '),
      );
      store.clients = [...store.clients, { ...row, created_at: versionStamp(), updated_at: null }];
      const answer: ClientRegistered = {
        id: row.id,
        client_id: row.client_id,
        client_secret: row.is_confidential ? REGISTERED_SECRET : null,
        name: row.name,
        is_confidential: row.is_confidential,
        application_type: row.application_type,
        token_endpoint_auth_method: row.token_endpoint_auth_method,
        redirect_uris: sent.redirect_uris,
        allowed_scopes: sent.allowed_scopes,
        resource_uri: null,
        id_token_signed_response_alg: row.id_token_signed_response_alg,
      };
      return HttpResponse.json(answer);
    }),
    http.post(`*${CLIENTS_ENDPOINT}/:id/secret`, ({ params: { id }, request }) => {
      const current = store.clients.find((row) => row.id === id);
      if (current === undefined) {
        return notFound();
      }
      // A POST action is held only to the If-Match it sends.
      const refused = request.headers.has('If-Match') ? refuseStale(request, current) : null;
      if (refused !== null) {
        return refused;
      }
      if (!current.is_confidential) {
        return HttpResponse.json({ detail: 'a public client has no secret' }, { status: HTTP_BAD_REQUEST });
      }
      store.secretsRotated += 1;
      store.clients = store.clients.map((row) => (row.id === current.id ? { ...row, updated_at: versionStamp() } : row));
      return HttpResponse.json({ client_id: current.client_id, client_secret: ROTATED_SECRET });
    }),
    ...restTable({
      rows: () => store.clients,
      set: (rows) => {
        store.clients = rows;
      },
      schema: OauthClientSchema,
      endpoint: CLIENTS_ENDPOINT,
      single: 'oauth_client',
      plural: 'oauth_clients',
      filters: [],
    }),
  ];
}
