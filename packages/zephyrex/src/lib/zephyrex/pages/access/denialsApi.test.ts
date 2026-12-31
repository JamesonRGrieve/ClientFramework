// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ZephyrexClient } from '../../client';
import {
  type Denial,
  denialBody,
  deniedLevels,
  denialsPath,
  denyAccess,
  isForbidden,
  removeDenial,
  useAccessDenials,
} from './denialsApi';
import { denialHandlers, denialOf, INTERN_ROLE, RECORD, TEAM, TEAMMATE } from './denials.mocks';
import { type Call, recordingFetch, rowOf, writesOf } from '@/testing/msw';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const VERSION = '2026-12-30T09:00:00.000001';
const NO_LEVELS = {
  deny_view: false,
  deny_execute: false,
  deny_copy: false,
  deny_edit: false,
  deny_delete: false,
  deny_share: false,
};

describe('the access denials API', () => {
  let denials: Denial[] = [];
  let calls: Call[] = [];

  beforeEach(() => {
    denials = [
      denialOf('d-edit', { user_id: TEAMMATE, deny_edit: true, deny_share: true }),
      { ...denialOf('d-other', { team_id: TEAM, deny_view: true }), resource_id: 'agent-other' },
    ];
    const recording = recordingFetch(denialHandlers(denials));
    calls = recording.calls;
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names one record’s denials by its table and id', () => {
    expect(denialsPath('agents', 'a/b')).toBe('/v1/access-denial/agents/a%2Fb');
  });

  it('reads the denials of that record only', async () => {
    const { result } = renderHook(() => useAccessDenials(RECORD.type, RECORD.id), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.data?.map(({ id }) => id)).toEqual(['d-edit']);
    });
  });

  it('tells a refusal to someone who may not share the record from other failures', () => {
    expect(isForbidden(new ApiError(403, '{"detail":"no"}'))).toBe(true);
    expect(isForbidden(new ApiError(404, '{"detail":"no"}'))).toBe(false);
    expect(isForbidden(new Error('down'))).toBe(false);
    expect(isForbidden(undefined)).toBe(false);
  });

  it('lists what a denial forbids in the server’s order', () => {
    expect(deniedLevels(rowOf(denials, 'd-edit')).map(({ field }) => field)).toEqual(['deny_edit', 'deny_share']);
  });

  it('names a person, a team, or one role within a team, and an end only when given', () => {
    expect(
      denialBody(RECORD.type, RECORD.id, { kind: 'user', userId: TEAMMATE }, { fields: ['deny_copy'], expiresAt: null }),
    ).toEqual({ resource_type: 'agents', resource_id: 'agent-scribe', user_id: TEAMMATE, ...NO_LEVELS, deny_copy: true });
    expect(
      denialBody(
        RECORD.type,
        RECORD.id,
        { kind: 'team', teamId: TEAM, roleId: INTERN_ROLE },
        { fields: ['deny_view'], expiresAt: '2027-01-31T06:59:59.000Z' },
      ),
    ).toEqual({
      resource_type: 'agents',
      resource_id: 'agent-scribe',
      team_id: TEAM,
      role_id: INTERN_ROLE,
      ...NO_LEVELS,
      deny_view: true,
      expires_at: '2027-01-31T06:59:59.000Z',
    });
    expect(
      denialBody(RECORD.type, RECORD.id, { kind: 'team', teamId: TEAM, roleId: null }, { fields: [], expiresAt: null }),
    ).not.toHaveProperty('role_id');
  });

  it('makes a denial, and removes one as read, guarded by its version', async () => {
    await expect(
      denyAccess(
        client,
        RECORD.type,
        RECORD.id,
        { kind: 'user', userId: TEAMMATE },
        { fields: ['deny_execute'], expiresAt: null },
      ),
    ).resolves.toMatchObject({ user_id: TEAMMATE, deny_execute: true });
    await removeDenial(client, rowOf(denials, 'd-edit'));
    expect(writesOf(calls).map(([method, path, , ifMatch]) => [method, path, ifMatch])).toEqual([
      ['POST', '/v1/access-denial', null],
      ['DELETE', '/v1/access-denial/d-edit', `"${VERSION}"`],
    ]);
    expect(denials.map(({ id }) => id)).toEqual(['d-other', 'denial-1']);
  });
});
