// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from './client';
import { RegistryApi } from './registry';

const HTTP_OK = 200;

interface Sent {
  call: string;
  body: string | null;
}

/** A RegistryApi whose every request is answered with an empty page; each call is recorded. */
function recording(): { registry: RegistryApi; sent: Sent[] } {
  const sent: Sent[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    sent.push({
      call: `${init?.method ?? 'GET'} ${input instanceof Request ? input.url : input.toString()}`,
      body: typeof init?.body === 'string' ? init.body : null,
    });
    return Promise.resolve(
      new Response(JSON.stringify({ items: [] }), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } }),
    );
  });
  return { registry: new RegistryApi(new ApiClient({ baseUrl: '', fetchImpl })), sent };
}

describe('RegistryApi', () => {
  it('lists each registry resource under /v1', async () => {
    const { registry, sent } = recording();
    await registry.listExtensions();
    await registry.listAbilities();
    await registry.listProviders();
    await registry.listProviderInstances();
    await registry.listRotations();
    await registry.listRotationProviderInstances();
    expect(sent.map(({ call }) => call)).toEqual([
      'GET /v1/extension',
      'GET /v1/ability',
      'GET /v1/provider',
      'GET /v1/provider_instance',
      'GET /v1/rotation',
      'GET /v1/rotation_provider_instance',
    ]);
  });

  it('asks for soft-deleted rotations only when told to', async () => {
    const { registry, sent } = recording();
    await registry.listRotations({ includeDeleted: true });
    await registry.listRotationProviderInstances({ includeDeleted: true });
    expect(sent.map(({ call }) => call)).toEqual([
      'GET /v1/rotation?include_deleted=true',
      'GET /v1/rotation_provider_instance?include_deleted=true',
    ]);
  });

  it('searches by POST, the criteria under the resource key and the paging in the query', async () => {
    const { registry, sent } = recording();
    await registry.searchExtensions({ name: { eq: 'email' } }, { page: 2 });
    await registry.searchAbilities({ name: { eq: 'send' } });
    await registry.searchRotations({ strategy: { eq: 'round_robin' } });
    expect(sent).toEqual([
      { call: 'POST /v1/extension/search?page=2', body: JSON.stringify({ extension: { name: { eq: 'email' } } }) },
      { call: 'POST /v1/ability/search', body: JSON.stringify({ ability: { name: { eq: 'send' } } }) },
      { call: 'POST /v1/rotation/search', body: JSON.stringify({ rotation: { strategy: { eq: 'round_robin' } } }) },
    ]);
  });
});
