// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleWriteError, ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  clientOf,
  clientsFixture,
  clientsHandlers,
  type ClientsStore,
  NATIVE_APP_ID,
  REGISTERED_SECRET,
  ROTATED_KIDS,
  ROTATED_SECRET,
  WEB_APP_ID,
  WEB_CLIENT_ID,
} from './clients.mocks';
import {
  clientProblem,
  deleteClient,
  type OauthClient,
  redirectUrisOf,
  registerClient,
  rotateClientSecret,
  rotateSigningKeys,
  updateClient,
} from './clientsApi';

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

const serve = (store: ClientsStore): ZephyrexClient => {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(clientsHandlers(store))));
  return new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
};

describe('clientsApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the stored redirect URIs as a list, and none when they will not parse', () => {
    const store = clientsFixture();
    expect(redirectUrisOf(clientOf(store, WEB_APP_ID))).toEqual(['https://notes.example.com/callback']);
    const broken: OauthClient = { ...clientOf(store, WEB_APP_ID), redirect_uris: 'not json' };
    expect(redirectUrisOf(broken)).toEqual([]);
  });

  it('registers a client and answers its secret, once', async () => {
    const store = clientsFixture();
    const registered = await registerClient(serve(store), {
      name: 'Board',
      redirect_uris: ['https://board.example.com/cb'],
      is_confidential: true,
      application_type: 'web',
      allowed_scopes: ['openid'],
    });
    expect(registered).toMatchObject({ name: 'Board', client_secret: REGISTERED_SECRET, allowed_scopes: ['openid'] });
    expect(store.clients.map((row) => row.name)).toContain('Board');
  });

  it('replaces a secret, guarded by the client as loaded', async () => {
    const store = clientsFixture();
    const client = serve(store);
    await expect(rotateClientSecret(client, clientOf(store, WEB_APP_ID))).resolves.toEqual({
      client_id: WEB_CLIENT_ID,
      client_secret: ROTATED_SECRET,
    });
    // The rotation stamped a new version: the old view is stale now.
    const seen: OauthClient = { ...clientOf(store, WEB_APP_ID), updated_at: '2026-01-01T00:00:00' };
    await expect(rotateClientSecret(client, seen)).rejects.toBeInstanceOf(StaleWriteError);
    expect(store.secretsRotated).toBe(1);
  });

  it('turns a client off and deletes one, each guarded by its version', async () => {
    const store = clientsFixture();
    const client = serve(store);
    const off = await updateClient(client, clientOf(store, WEB_APP_ID), { is_enabled: false });
    expect(off.is_enabled).toBe(false);
    await deleteClient(client, clientOf(store, NATIVE_APP_ID));
    expect(store.clients.map((row) => row.id)).toEqual([WEB_APP_ID]);
    const stale: OauthClient = { ...off, updated_at: '2026-01-01T00:00:00' };
    await expect(deleteClient(client, stale)).rejects.toBeInstanceOf(StaleWriteError);
  });

  it('rotates the signing keys for the operator only', async () => {
    const store = clientsFixture();
    const client = serve(store);
    await expect(rotateSigningKeys(client)).rejects.toMatchObject({ status: HTTP_FORBIDDEN });
    store.root = true;
    await expect(rotateSigningKeys(client)).resolves.toEqual(ROTATED_KIDS);
  });

  it('words each refusal plainly, and keeps the server’s reason for a bad registration', () => {
    const fallback = 'Not done.';
    const refused = (status: number, detail?: string): ApiError =>
      new ApiError(status, JSON.stringify(detail === undefined ? {} : { detail }));
    expect(clientProblem(refused(HTTP_BAD_REQUEST, 'unsupported scopes'), fallback)).toBe('unsupported scopes');
    expect(clientProblem(refused(HTTP_CONFLICT, 'taken'), fallback)).toBe('taken');
    expect(clientProblem(refused(HTTP_FORBIDDEN), fallback)).toContain('owner');
    expect(clientProblem(refused(HTTP_TOO_MANY), fallback)).toContain('Too many');
    expect(clientProblem(refused(HTTP_SERVER_ERROR, 'boom'), fallback)).toBe(refused(HTTP_SERVER_ERROR, 'boom').message);
    expect(clientProblem(new Error('offline'), fallback)).toBe('offline');
    expect(clientProblem('???', fallback)).toBe(fallback);
  });
});
