// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import {
  type AgentKey,
  agentLimit,
  askPath,
  issueAgentKey,
  revokeAgentKey,
  rotateAgentKey,
  useAgentKeys,
} from './agentKeysApi';
import { AGENT_ID, agentKeyHandlers, MOCK_KEY_PREFIX } from './agents.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const KEYS_PATH = '/v1/auth/api-keys';
const VERSION = '2026-12-01T09:00:00.000001';

const key = (id: string, limitedTo: string | null): AgentKey => ({
  id,
  name: id,
  created_at: '2026-12-01T09:00:00',
  updated_at: VERSION,
  limited_to: limitedTo,
});

describe('the agent keys API', () => {
  let keys: AgentKey[] = [];
  let calls: Call[] = [];

  beforeEach(() => {
    keys = [key('mine', agentLimit(AGENT_ID)), key('broad', null), key('theirs', agentLimit('clerk'))];
    const recording = recordingFetch(agentKeyHandlers(keys));
    calls = recording.calls;
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the agent a key is limited to, and where a program asks it', () => {
    expect(agentLimit('a/b')).toBe('agent:a/b');
    expect(askPath('a/b')).toBe('/v1/agent/a%2Fb/ask');
  });

  it('reads only the live keys limited to the agent', async () => {
    keys.push({ ...key('gone', agentLimit(AGENT_ID)), is_revoked: true });
    const { result } = renderHook(() => useAgentKeys(AGENT_ID), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.keys?.map(({ id }) => id)).toEqual(['mine']);
    });
  });

  it('issues a key limited to the agent, with an expiry only when given', async () => {
    await expect(issueAgentKey(client, AGENT_ID, 'Report', undefined)).resolves.toMatchObject({
      name: 'Report',
      key: `${MOCK_KEY_PREFIX}1`,
    });
    await issueAgentKey(client, AGENT_ID, 'Brief', '2026-12-31T23:59:59.000Z');
    expect(writesOf(calls).map(([, , body]) => body)).toEqual([
      JSON.stringify({ name: 'Report', limited_to: `agent:${AGENT_ID}` }),
      JSON.stringify({ name: 'Brief', limited_to: `agent:${AGENT_ID}`, expires_at: '2026-12-31T23:59:59.000Z' }),
    ]);
  });

  it('rotates and revokes a key as read, each guarded by its version', async () => {
    await rotateAgentKey(client, rowOf(keys, 'mine'));
    await revokeAgentKey(client, rowOf(keys, 'broad'));
    expect(writesOf(calls)).toEqual([
      ['POST', `${KEYS_PATH}/rotate`, JSON.stringify({ key_id: 'mine' }), `"${VERSION}"`],
      ['DELETE', `${KEYS_PATH}/broad`, undefined, `"${VERSION}"`],
    ]);
    expect(keys.at(-1)).toMatchObject({ limited_to: agentLimit(AGENT_ID) });
  });
});
