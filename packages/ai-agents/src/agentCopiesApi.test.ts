// SPDX-License-Identifier: AGPL-3.0-or-later
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { agentFileName, cloneAgent, exportAgent, importAgent } from './agentCopiesApi';
import { AGENT_ID, type AgentStore, agentsFixture } from './agents.mocks';
import { AGENT_ENDPOINT } from './agentsApi';
import { recordCalls } from './testing.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const HTTP_CONFLICT = 409;

describe('copies of an agent', () => {
  let store: AgentStore;
  beforeEach(() => {
    store = agentsFixture();
    recordCalls(store);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clones an agent into a new one of the user’s, with what it lacks', async () => {
    const { agent, leftOut } = await cloneAgent(client, AGENT_ID);
    expect(agent.name).toBe('Scribe (copy)');
    expect(store.agents.map(({ id }) => id)).toContain(agent.id);
    expect(leftOut.tools).toEqual([{ extension: 'email', name: 'send_email' }]);
    expect(leftOut.never_copied).toContain('memories');
  });

  it('saves an agent as the server’s file, and loads it again without its tools', async () => {
    const file = await exportAgent(client, AGENT_ID);
    expect(file).toMatchObject({ format: 'zephyrex.agent', agent: { name: 'Scribe', rotation: 'Fast models' } });
    const { agent, leftOut } = await importAgent(client, JSON.stringify(file));
    expect(agent.name).toBe('Scribe');
    expect(agent.rotation_id).toBeNull();
    expect(leftOut.tools).toEqual([{ extension: 'ext-web', name: 'web_search' }]);
    expect(leftOut.rotation).toBe(true);
  });

  it('says a file that is not JSON, or that the server refuses, in words', async () => {
    await expect(importAgent(client, 'not json')).rejects.toThrow('That file is not an agent’s file: it is not JSON.');
    await expect(importAgent(client, JSON.stringify({ format: 'other' }))).rejects.toThrow(
      'That file can’t be loaded: Not an agent’s file',
    );
  });

  it('says an agent too large for a file in words', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fetchFrom([
          http.get(`*${AGENT_ENDPOINT}/:id/export`, () =>
            HttpResponse.json({ detail: 'An agent’s file has at most 100 context prompts' }, { status: HTTP_CONFLICT }),
          ),
        ]),
      ),
    );
    await expect(exportAgent(client, AGENT_ID)).rejects.toThrow(
      'This agent is too large to save as a file: An agent’s file has at most 100 context prompts',
    );
  });
});

describe('agentFileName', () => {
  it('keeps letters and digits, the rest as dashes', () => {
    expect(agentFileName('Scribe (copy) 2')).toBe('Scribe-copy-2.agent.json');
    expect(agentFileName('Café')).toBe('Cafe.agent.json');
    expect(agentFileName('***')).toBe('agent.agent.json');
  });
});
