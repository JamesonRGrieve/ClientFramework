// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleWriteError, ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  OLD_CRM_ID,
  PAYROLL_ID,
  providerOf,
  samlFixture,
  samlHandlers,
  type SamlStore,
  WIKI_ENTITY_ID,
  WIKI_ID,
} from './saml.mocks';
import {
  acsUrlProblem,
  createServiceProvider,
  deleteServiceProvider,
  EMPTY_FIELDS,
  fieldsOf,
  fieldsProblem,
  samlProblem,
  type ServiceProvider,
  type ServiceProviderFields,
  setServiceProvidersEnabled,
  updateServiceProvider,
} from './samlProviderApi';

const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_SERVER_ERROR = 500;
const OLD = '2026-01-01T00:00:00';

const serve = (store: SamlStore): ZephyrexClient => {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(samlHandlers(store))));
  return new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
};

const board: ServiceProviderFields = {
  ...EMPTY_FIELDS,
  name: 'Board',
  entity_id: 'https://board.example.com/saml',
  acs_urls: ['https://board.example.com/saml/acs'],
};

describe('samlProviderApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('holds an ACS URL to https, plain http to loopback only, with no fragment or credentials', () => {
    expect(acsUrlProblem('https://sp.example.com/acs')).toBeNull();
    expect(acsUrlProblem('http://localhost:8080/acs')).toBeNull();
    expect(acsUrlProblem('http://sp.example.com/acs')).toContain('must use https');
    expect(acsUrlProblem('https://sp.example.com/acs#top')).toContain('no fragment');
    expect(acsUrlProblem('https://user:pw@sp.example.com/acs')).toContain('no fragment or credentials');
    expect(acsUrlProblem('ftp://sp.example.com/acs')).toContain('not an absolute http(s) URL');
    expect(acsUrlProblem('/acs')).toContain('not an absolute http(s) URL');
  });

  it('checks a registration as the server would before it is sent', () => {
    expect(fieldsProblem(board)).toBeNull();
    expect(fieldsProblem({ ...board, name: ' ' })).toContain('Name');
    expect(fieldsProblem({ ...board, entity_id: 'has space' })).toContain('without spaces');
    expect(fieldsProblem({ ...board, acs_urls: [] })).toContain('ACS URLs');
    expect(fieldsProblem({ ...board, acs_urls: ['http://board.example.com/acs'] })).toContain('must use https');
    expect(fieldsProblem({ ...board, encrypt_assertions: true })).toContain('certificate');
  });

  it('reads a registered SP back into its form’s fields', () => {
    const payroll = providerOf(samlFixture(), PAYROLL_ID);
    expect(fieldsOf(payroll)).toMatchObject({ name: 'Payroll', require_signed_requests: true });
    expect(fieldsOf({ ...payroll, certificate: undefined }).certificate).toBeNull();
  });

  it('registers an SP, and refuses an entity ID already registered', async () => {
    const store = samlFixture();
    const client = serve(store);
    await expect(createServiceProvider(client, board)).resolves.toMatchObject({ name: 'Board', enabled: true });
    await expect(createServiceProvider(client, { ...board, entity_id: WIKI_ENTITY_ID })).rejects.toMatchObject({
      status: HTTP_CONFLICT,
    });
  });

  it('changes and deletes an SP, each guarded by its version', async () => {
    const store = samlFixture();
    const client = serve(store);
    const renamed = await updateServiceProvider(client, providerOf(store, WIKI_ID), { name: 'Team wiki' });
    expect(renamed.name).toBe('Team wiki');
    const stale: ServiceProvider = { ...renamed, updated_at: OLD };
    await expect(deleteServiceProvider(client, stale)).rejects.toBeInstanceOf(StaleWriteError);
    await deleteServiceProvider(client, providerOf(store, WIKI_ID));
    expect(store.providers.map((row) => row.id)).not.toContain(WIKI_ID);
  });

  it('turns several on at once, and none when one of them changed since it was loaded', async () => {
    const store = samlFixture();
    const client = serve(store);
    const wiki = providerOf(store, WIKI_ID);
    const crm = providerOf(store, OLD_CRM_ID);
    await expect(setServiceProvidersEnabled(client, [wiki, { ...crm, updated_at: OLD }], false)).rejects.toBeInstanceOf(
      StaleWriteError,
    );
    expect(providerOf(store, WIKI_ID).enabled).toBe(true);
    const turned = await setServiceProvidersEnabled(client, [wiki, crm], true);
    expect(turned.map((row) => row.enabled)).toEqual([true, true]);
    expect(providerOf(store, OLD_CRM_ID).enabled).toBe(true);
    expect(store.batches).toBe(1);
  });

  it('words each refusal plainly, and keeps the server’s reason for a bad registration', () => {
    const fallback = 'Not done.';
    const refused = (status: number, detail?: string): ApiError =>
      new ApiError(status, JSON.stringify(detail === undefined ? {} : { detail }));
    expect(samlProblem(refused(HTTP_FORBIDDEN), fallback)).toContain('administrator');
    expect(samlProblem(refused(HTTP_CONFLICT, 'taken'), fallback)).toBe('taken');
    expect(samlProblem(refused(HTTP_UNPROCESSABLE, 'certificate: bad PEM'), fallback)).toBe('certificate: bad PEM');
    expect(samlProblem(refused(HTTP_SERVER_ERROR, 'boom'), fallback)).toBe(refused(HTTP_SERVER_ERROR, 'boom').message);
    expect(samlProblem(new Error('offline'), fallback)).toBe('offline');
    expect(samlProblem('???', fallback)).toBe(fallback);
  });
});
