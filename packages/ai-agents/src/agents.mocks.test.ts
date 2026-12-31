// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom, rowOf } from 'zephyrex/testing/msw';
import type { AgentKey } from './agentKeysApi';
import {
  AGENT_ID,
  agentHandlers,
  agentKeyHandlers,
  agentsFixture,
  FIXTURE_VERSION,
  MOCK_KEY_PREFIX,
  TURN_ID,
} from './agents.mocks';

const KEYS = '/v1/auth/api-keys';
const SCRIBE_LIMIT = 'agent:scribe';

const BASE = 'http://localhost:1996';
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NOT_FOUND = 404;
const HTTP_PRECONDITION_FAILED = 412;
const HTTP_PRECONDITION_REQUIRED = 428;
const LOADED = `"${FIXTURE_VERSION}"`;

const request = (method: string, body?: object, ifMatch?: string): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  headers: ifMatch === undefined ? {} : { 'If-Match': ifMatch },
});

describe('the mock agents server', () => {
  it('holds a change to the row’s version', async () => {
    const serve = fetchFrom(agentHandlers());
    const url = `${BASE}/v1/agent/${AGENT_ID}`;
    const rename = { agent: { name: 'Clerk' } };
    expect((await serve(url, request('PUT', rename))).status).toBe(HTTP_PRECONDITION_REQUIRED);
    expect((await serve(url, request('PUT', rename, LOADED))).status).toBe(HTTP_OK);
    expect((await serve(url, request('PUT', rename, LOADED))).status).toBe(HTTP_PRECONDITION_FAILED);
    expect((await serve(`${BASE}/v1/agent/gone`, request('DELETE', undefined, LOADED))).status).toBe(HTTP_NOT_FOUND);
  });

  it('lists only the rows a filter names, and sets what the server would on a new row', async () => {
    const store = agentsFixture();
    const serve = fetchFrom(agentHandlers(store));
    const listed = await serve(`${BASE}/v1/invocation-trigger?agent_id=helper`, request('GET'));
    await expect(listed.json()).resolves.toEqual({ invocation_triggers: [] });
    const made = await serve(`${BASE}/v1/agent`, request('POST', { agent: { name: 'Clerk', rotation_id: null } }));
    expect(made.status).toBe(HTTP_CREATED);
    expect(rowOf(store.agents, 'agent-1')).toMatchObject({ name: 'Clerk', favourite: false, user_id: 'u-me' });
  });

  it('runs a turn of an agent there is, and serves a turn’s activities nested', async () => {
    const store = agentsFixture();
    const serve = fetchFrom(agentHandlers(store));
    expect((await serve(`${BASE}/v1/agent/gone/turn`, request('POST', { payload: null }))).status).toBe(HTTP_NOT_FOUND);
    expect((await serve(`${BASE}/v1/agent/${AGENT_ID}/turn`, request('POST', {}))).status).toBe(HTTP_OK);
    expect(rowOf(store.turns, 'turn-new-1')).toMatchObject({ agent_id: AGENT_ID, payload: null, status: 'succeeded' });
    const tree = await serve(`${BASE}/v1/activity/hierarchy/${TURN_ID}`, request('GET'));
    await expect(tree.json()).resolves.toMatchObject({
      activities: { 'act-search': { children: { 'act-page': { children: {} } } } },
    });
  });

  it('serves one activity with its turn, and none that is not there', async () => {
    const serve = fetchFrom(agentHandlers(agentsFixture()));
    const one = await serve(`${BASE}/v1/activity/act-page`, request('GET'));
    await expect(one.json()).resolves.toMatchObject({ activity: { id: 'act-page', invocation_instance_id: TURN_ID } });
    expect((await serve(`${BASE}/v1/activity/gone`, request('GET'))).status).toBe(HTTP_NOT_FOUND);
  });

  it('serves API keys: issues one limited to an agent, keeps the limit across a rotation, and holds each change to the key’s version', async () => {
    const keys: AgentKey[] = [];
    const serve = fetchFrom(agentKeyHandlers(keys));
    await expect((await serve(`${BASE}/v1/extension`, request('GET'))).json()).resolves.toMatchObject({
      extensions: [{ name: 'auth_api_keys' }],
    });
    const issued = await serve(`${BASE}${KEYS}/issue`, request('POST', { name: 'Report', limited_to: SCRIBE_LIMIT }));
    await expect(issued.json()).resolves.toEqual({ id: 'key-1', name: 'Report', key: `${MOCK_KEY_PREFIX}1` });
    const [first] = keys;
    const seen = `"${first?.updated_at ?? ''}"`;
    expect((await serve(`${BASE}${KEYS}/rotate`, request('POST', { key_id: 'key-1' }))).status).toBe(
      HTTP_PRECONDITION_REQUIRED,
    );
    expect((await serve(`${BASE}${KEYS}/key-1`, request('DELETE', undefined, '"old"'))).status).toBe(
      HTTP_PRECONDITION_FAILED,
    );
    expect((await serve(`${BASE}${KEYS}/rotate`, request('POST', { key_id: 'key-1' }, seen))).status).toBe(HTTP_OK);
    expect(keys.map(({ id, limited_to: limit, is_revoked: revoked }) => [id, limit, revoked === true])).toEqual([
      ['key-1', SCRIBE_LIMIT, true],
      ['key-2', SCRIBE_LIMIT, false],
    ]);
    expect((await serve(`${BASE}${KEYS}/key-1`, request('DELETE', undefined, seen))).status).toBe(HTTP_NOT_FOUND);
  });
});
