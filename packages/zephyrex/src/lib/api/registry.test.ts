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

/** Every list's plural, with no rows: what each route answers when there is nothing to list. */
const NO_ROWS = {
  extensions: [],
  abilities: [],
  providers: [],
  provider_instances: [],
  rotations: [],
  rotation_provider_instances: [],
};

/** A RegistryApi whose every request is answered with `answer`; each call is recorded. */
function recording(answer: object = NO_ROWS): { registry: RegistryApi; sent: Sent[] } {
  const sent: Sent[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    sent.push({
      call: `${init?.method ?? 'GET'} ${input instanceof Request ? input.url : input.toString()}`,
      body: typeof init?.body === 'string' ? init.body : null,
    });
    return Promise.resolve(
      new Response(JSON.stringify(answer), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } }),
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
      'GET /v1/provider/instance',
      'GET /v1/rotation',
      'GET /v1/rotation/provider/instance',
    ]);
  });

  it('asks for soft-deleted rotations only when told to', async () => {
    const { registry, sent } = recording();
    await registry.listRotations({ includeDeleted: true });
    await registry.listRotationProviderInstances({ includeDeleted: true });
    expect(sent.map(({ call }) => call)).toEqual([
      'GET /v1/rotation?include_deleted=true',
      'GET /v1/rotation/provider/instance?include_deleted=true',
    ]);
  });

  it('searches by POST, the criteria under the resource key and the paging in the query', async () => {
    const { registry, sent } = recording();
    await registry.searchExtensions({ name: { eq: 'email' } }, { page: 2 });
    await registry.searchAbilities({ name: { eq: 'send' } });
    await registry.searchRotations({ name: { eq: 'Mail' } });
    expect(sent).toEqual([
      { call: 'POST /v1/extension/search?page=2', body: JSON.stringify({ extension: { name: { eq: 'email' } } }) },
      { call: 'POST /v1/ability/search', body: JSON.stringify({ ability: { name: { eq: 'send' } } }) },
      { call: 'POST /v1/rotation/search', body: JSON.stringify({ rotation: { name: { eq: 'Mail' } } }) },
    ]);
  });

  it('reads the rows under the resource’s plural as a page of items', async () => {
    const rows = [{ id: 'r1', rotation_id: 'rot', provider_instance_id: 'i1', parent_id: null }];
    const { registry } = recording({ rotation_provider_instances: rows });
    expect((await registry.listRotationProviderInstances()).data).toEqual({ items: rows });
    const searched = recording({ abilities: [{ id: 'a1', extension_id: 'e1', name: 'send' }] });
    expect((await searched.registry.searchAbilities({})).data.items.map(({ name }) => name)).toEqual(['send']);
  });

  it('refuses an answer without the plural, so a wrong key or route never reads as no rows', async () => {
    const { registry } = recording({ items: [{ id: 'x' }] });
    await expect(registry.listExtensions()).rejects.toThrow('The answer to /v1/extension has no extensions');
    await expect(registry.searchRotations({})).rejects.toThrow('The answer to /v1/rotation/search has no rotations');
  });
});
