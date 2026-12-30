// SPDX-License-Identifier: AGPL-3.0-or-later
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useConnections } from './useConnections';
import { withSession } from '@/testing/session';
import { TestWrapper as wrapper } from '@/testing/TestWrapper';

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_UNAVAILABLE = 503;
const ROTATIONS_PATH = '/v1/rotation';
const CREATED = '2026-12-30T00:00:00Z';

const json = (body: object, status = HTTP_OK): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** What the server answers on each path, as its list routes do. */
const ANSWERS: Partial<Record<string, object>> = {
  '/v1/user': { user: { id: 'u-me', email: 'me@example.com' } },
  '/v1/extension': { extensions: [{ id: 'ext-email', name: 'email' }] },
  '/v1/ability': { abilities: [{ id: 'ab-send', extension_id: 'ext-email', name: 'send' }] },
  '/v1/provider': { providers: [{ id: 'p-sg', name: 'sendgrid' }] },
  '/v1/provider/extension': {
    provider_extensions: [
      { id: 'pe-sg', provider_id: 'p-sg', extension_id: 'ext-email' },
      // A link read without its id is left out: nothing can name it.
      { provider_id: 'p-sg', extension_id: 'ext-other' },
    ],
  },
  '/v1/extension/ability/provider': {
    provider_extension_abilities: [{ id: 'pea-1', provider_extension_id: 'pe-sg', ability_id: 'ab-send' }],
  },
  '/v1/provider/instance': {
    provider_instances: [{ id: 'i-sg', name: 'Work SendGrid', provider_id: 'p-sg', created_at: CREATED }],
  },
  '/v1/extension/ability/provider/instance': {
    provider_instance_extension_abilities: [
      { id: 'ia-1', provider_instance_id: 'i-sg', provider_extension_ability_id: 'pea-1', state: true },
    ],
  },
  [ROTATIONS_PATH]: { rotations: [{ id: 'r-mail', name: 'Mail', extension_id: 'ext-email', description: null }] },
  '/v1/rotation/provider/instance': {
    rotation_provider_instances: [{ id: 'm1', rotation_id: 'r-mail', provider_instance_id: 'i-sg' }],
  },
};

describe('useConnections', () => {
  let signOut: () => void = () => undefined;
  let rotationsDown: boolean;

  beforeEach(() => {
    signOut = withSession();
    rotationsDown = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | string) => {
        const { pathname } = new URL(String(input));
        if (pathname === ROTATIONS_PATH && rotationsDown) {
          return Promise.resolve(json({ detail: 'Server unavailable' }, HTTP_UNAVAILABLE));
        }
        const answer = ANSWERS[pathname];
        return Promise.resolve(answer === undefined ? json({ detail: 'Not found' }, HTTP_NOT_FOUND) : json(answer));
      }),
    );
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('reads every part of the catalog from its route', async () => {
    const { result } = renderHook(() => useConnections(), { wrapper });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    const { catalog, problems } = result.current;
    expect(problems).toEqual([]);
    expect(catalog.extensions.map(({ id }) => id)).toEqual(['ext-email']);
    expect(catalog.abilities.map(({ id }) => id)).toEqual(['ab-send']);
    expect(catalog.providers.map(({ id }) => id)).toEqual(['p-sg']);
    expect(catalog.providerExtensions).toEqual([{ id: 'pe-sg', provider_id: 'p-sg', extension_id: 'ext-email' }]);
    expect(catalog.providerAbilities.map(({ id }) => id)).toEqual(['pea-1']);
    expect(catalog.instances.map(({ id }) => id)).toEqual(['i-sg']);
    expect(catalog.instanceAbilities.map(({ state }) => state)).toEqual([true]);
    expect(catalog.rotations.map(({ extension_id: extension }) => extension)).toEqual(['ext-email']);
    expect(catalog.members.map(({ rotation_id: rotation }) => rotation)).toEqual(['r-mail']);
  });

  it('names a read that failed, and asks it again on retry', async () => {
    rotationsDown = true;
    const { result } = renderHook(() => useConnections(), { wrapper });
    await waitFor(() => {
      expect(result.current.problems.map(({ what }) => what)).toEqual(['the rotations you can use']);
    });
    expect(result.current.catalog.rotations).toEqual([]);
    // A failed read has not answered: the empty rotations say nothing.
    expect(result.current.answered.has('rotations')).toBe(false);
    expect(result.current.answered.has('members')).toBe(true);
    rotationsDown = false;
    await result.current.problems[0]?.retry();
    await waitFor(() => {
      expect(result.current.problems).toEqual([]);
    });
    expect(result.current.catalog.rotations.map(({ name }) => name)).toEqual(['Mail']);
  });
});
