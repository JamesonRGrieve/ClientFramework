// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  FIXTURE_VERSION,
  FORBIDDEN_DETAIL,
  OLD_CRM_ID,
  providerOf,
  samlFixture,
  samlHandlers,
  WIKI_ENTITY_ID,
  WIKI_ID,
} from './saml.mocks';

const BASE = 'http://localhost:1996';
const PROVIDERS = `${BASE}/v1/saml_provider/service_provider`;
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_PRECONDITION_FAILED = 412;
const HTTP_PRECONDITION_REQUIRED = 428;
const LOADED = `"${FIXTURE_VERSION}"`;

const send = (method: string, body: object, ifMatch?: string): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: ifMatch === undefined ? {} : { 'If-Match': ifMatch },
});
const registration = (entityId: string): RequestInit =>
  send('POST', {
    saml_service_provider: {
      name: 'Board',
      entity_id: entityId,
      acs_urls: ['https://board.example.com/acs'],
      certificate: null,
      require_signed_requests: false,
      encrypt_assertions: false,
      name_id_format: 'persistent',
      released_attributes: [],
      allow_idp_initiated: false,
      enabled: true,
    },
  });
const batch = (enabled: boolean, versions: Record<string, string>): RequestInit =>
  send('PUT', {
    saml_service_provider: { enabled },
    target_ids: Object.entries(versions).map(([id, version]) => ({ id, if_match: version })),
  });

describe('the mock saml_provider server', () => {
  it('serves ROOT only, refusing anyone else on every route', async () => {
    const store = { ...samlFixture(), root: false };
    const serve = fetchFrom(samlHandlers(store));
    const listed = await serve(PROVIDERS);
    expect(listed.status).toBe(HTTP_FORBIDDEN);
    expect(await listed.json()).toEqual({ detail: FORBIDDEN_DETAIL });
    expect((await serve(`${PROVIDERS}/${WIKI_ID}`, { method: 'DELETE' })).status).toBe(HTTP_FORBIDDEN);
  });

  it('registers an SP, and refuses an entity ID already registered', async () => {
    const store = samlFixture();
    const serve = fetchFrom(samlHandlers(store));
    expect((await serve(PROVIDERS, registration('https://board.example.com/saml'))).ok).toBe(true);
    expect((await serve(PROVIDERS, registration(WIKI_ENTITY_ID))).status).toBe(HTTP_CONFLICT);
    expect(store.providers).toHaveLength(4);
  });

  it('changes one SP only with its current version', async () => {
    const store = samlFixture();
    const serve = fetchFrom(samlHandlers(store));
    const rename = { saml_service_provider: { name: 'Team wiki' } };
    expect((await serve(`${PROVIDERS}/${WIKI_ID}`, send('PUT', rename))).status).toBe(HTTP_PRECONDITION_REQUIRED);
    expect((await serve(`${PROVIDERS}/${WIKI_ID}`, send('PUT', rename, LOADED))).status).toBe(HTTP_OK);
    expect(providerOf(store, WIKI_ID).name).toBe('Team wiki');
  });

  it('changes a batch only when every target is at its current version', async () => {
    const store = samlFixture();
    const serve = fetchFrom(samlHandlers(store));
    const stale = batch(true, { [WIKI_ID]: LOADED, [OLD_CRM_ID]: '"2026-01-01T00:00:00"' });
    expect((await serve(PROVIDERS, stale)).status).toBe(HTTP_PRECONDITION_FAILED);
    expect(providerOf(store, OLD_CRM_ID).enabled).toBe(false);
    const current = await serve(PROVIDERS, batch(true, { [WIKI_ID]: LOADED, [OLD_CRM_ID]: LOADED }));
    expect(current.status).toBe(HTTP_OK);
    expect(providerOf(store, OLD_CRM_ID).enabled).toBe(true);
    expect(store.batches).toBe(1);
  });
});
