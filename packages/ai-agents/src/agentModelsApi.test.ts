// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { loaded, TestWrapper, testConfig } from 'zephyrex/testing';
import { type Call, rowOf, writesOf } from 'zephyrex/testing/msw';
import { linkAgentModel, modelUse, useAgentModelActions, useAgentModels } from './agentModelsApi';
import { AGENT_ID, agentsFixture, FIXTURE_VERSION } from './agents.mocks';
import { recordCalls } from './testing.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const LOADED = `"${FIXTURE_VERSION}"`;

describe('the agent models API', () => {
  let store = agentsFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    store = agentsFixture();
    calls = recordCalls(store);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the agent’s links to models, and none of another agent’s', async () => {
    const links = await loaded(() => useAgentModels(AGENT_ID));
    expect(links.map(({ id }) => id)).toEqual(['pia-cloud']);
    await expect(loaded(() => useAgentModels('helper'))).resolves.toEqual([]);
  });

  it('pins a model, turns a link between pinned and off, and removes one, each change guarded by the link as loaded', async () => {
    await expect(linkAgentModel(client, AGENT_ID, 'local', true)).resolves.toMatchObject({
      agent_id: AGENT_ID,
      provider_instance_id: 'local',
      enabled: true,
    });
    const actions = renderHook(() => useAgentModelActions(AGENT_ID), { wrapper: TestWrapper }).result;
    await expect(
      actions.current.update.save(rowOf(store.models, 'pia-cloud'), { enabled: true, provider_instance_id: 'local' }),
    ).resolves.toBe(true);
    const changed = rowOf(store.models, 'pia-cloud');
    expect(changed).toMatchObject({ provider_instance_id: 'cloud', enabled: true });
    await expect(actions.current.remove.save(changed, {})).resolves.toBe(true);
    expect(writesOf(calls)).toEqual([
      [
        'POST',
        '/v1/provider_instance_agent',
        '{"provider_instance_agent":{"agent_id":"scribe","provider_instance_id":"local","enabled":true}}',
        null,
      ],
      ['PUT', '/v1/provider_instance_agent/pia-cloud', '{"provider_instance_agent":{"enabled":true}}', LOADED],
      ['DELETE', '/v1/provider_instance_agent/pia-cloud', undefined, `"${changed.updated_at ?? ''}"`],
    ]);
  });

  it('reads how an agent uses a model from its links to it, one off among two winning', () => {
    const link = rowOf(store.models, 'pia-cloud');
    const pin = { ...link, id: 'pia-again', enabled: true };
    expect(modelUse([])).toBe('rotation');
    expect(modelUse([link])).toBe('off');
    expect(modelUse([pin])).toBe('pinned');
    expect(modelUse([pin, link])).toBe('off');
  });
});
