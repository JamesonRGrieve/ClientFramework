// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  clientOf,
  clientsFixture,
  clientsHandlers,
  FIXTURE_VERSION,
  NATIVE_APP_ID,
  REGISTERED_SECRET,
  ROTATED_KIDS,
  ROTATED_SECRET,
  SUPPORTED_SCOPES,
  WEB_APP_ID,
} from './clients.mocks';

const BASE = 'http://localhost:1996';
const CLIENTS = `${BASE}/v1/oauth2/clients`;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_PRECONDITION_FAILED = 412;
const HTTP_PRECONDITION_REQUIRED = 428;
const LOADED = `"${FIXTURE_VERSION}"`;

const send = (method: string, body: object, ifMatch?: string): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: ifMatch === undefined ? {} : { 'If-Match': ifMatch },
});
const registration = (uri: string): RequestInit =>
  send('POST', {
    name: 'Board',
    redirect_uris: [uri],
    is_confidential: true,
    application_type: 'web',
    allowed_scopes: ['openid'],
  });

describe('the mock oauth_provider client server', () => {
  it('registers a web app over https and answers its secret, refusing a plain http redirect URI', async () => {
    const store = clientsFixture();
    const serve = fetchFrom(clientsHandlers(store));
    const made = await serve(`${CLIENTS}/register`, registration('https://board.example.com/cb'));
    expect(made.status).toBe(HTTP_OK);
    expect(await made.json()).toMatchObject({ client_secret: REGISTERED_SECRET, name: 'Board' });
    expect((await serve(`${CLIENTS}/register`, registration('http://board.example.com/cb'))).status).toBe(
      HTTP_BAD_REQUEST,
    );
    expect(store.registrations).toHaveLength(2);
    expect(store.clients).toHaveLength(3);
  });

  it('rotates a confidential app’s secret, held to the If-Match it sends, and refuses a public app', async () => {
    const store = clientsFixture();
    const serve = fetchFrom(clientsHandlers(store));
    expect((await serve(`${CLIENTS}/${WEB_APP_ID}/secret`, send('POST', {}, '"stale"'))).status).toBe(
      HTTP_PRECONDITION_FAILED,
    );
    const rotated = await serve(`${CLIENTS}/${WEB_APP_ID}/secret`, send('POST', {}, LOADED));
    expect(await rotated.json()).toMatchObject({ client_secret: ROTATED_SECRET });
    expect((await serve(`${CLIENTS}/${NATIVE_APP_ID}/secret`, send('POST', {}))).status).toBe(HTTP_BAD_REQUEST);
    expect(store.secretsRotated).toBe(1);
  });

  it('changes and deletes an app only with its current version', async () => {
    const store = clientsFixture();
    const serve = fetchFrom(clientsHandlers(store));
    const off = send('PUT', { oauth_client: { is_enabled: false } });
    expect((await serve(`${CLIENTS}/${WEB_APP_ID}`, off)).status).toBe(HTTP_PRECONDITION_REQUIRED);
    const changed = send('PUT', { oauth_client: { is_enabled: false } }, LOADED);
    expect((await serve(`${CLIENTS}/${WEB_APP_ID}`, changed)).status).toBe(HTTP_OK);
    expect(clientOf(store, WEB_APP_ID).is_enabled).toBe(false);
    const removed = await serve(`${CLIENTS}/${NATIVE_APP_ID}`, { method: 'DELETE', headers: { 'If-Match': LOADED } });
    expect(removed.ok).toBe(true);
    expect(store.clients.map((row) => row.id)).toEqual([WEB_APP_ID]);
  });

  it('rotates the signing keys for the operator only, and lists the supported scopes', async () => {
    const store = clientsFixture();
    const serve = fetchFrom(clientsHandlers(store));
    expect((await serve(`${BASE}/v1/oauth2/keys/rotate`, send('POST', {}))).status).toBe(HTTP_FORBIDDEN);
    store.root = true;
    expect(await (await serve(`${BASE}/v1/oauth2/keys/rotate`, send('POST', {}))).json()).toEqual({ kids: ROTATED_KIDS });
    const discovery = await serve(`${BASE}/.well-known/openid-configuration`);
    expect(await discovery.json()).toEqual({ scopes_supported: SUPPORTED_SCOPES });
  });
});
