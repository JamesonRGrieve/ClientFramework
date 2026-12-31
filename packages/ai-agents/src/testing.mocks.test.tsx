// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { agentsFixture } from './agents.mocks';
import { useAgents } from './agentsApi';
import { useTeamExtensionRules } from './extensionRulesApi';
import { useAgentAccounts } from './agentAccountsApi';
import { recordCalls, renderAccounts, renderAgents, renderRules } from './testing.mocks';

const BASE = 'http://localhost:1996';

function ConnectionCount(): string {
  return `${String(useAgentAccounts('scribe').data?.length ?? 0)} connections`;
}

function RuleCount(): string {
  return `${String(useTeamExtensionRules().data?.length ?? 0)} rules`;
}

function AgentCount(): string {
  return `${String(useAgents().data?.length ?? 0)} agents`;
}

describe('the test helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('render under the Zephyrex test app, answering the agent routes from the fixture', async () => {
    expect(await renderAgents(<AgentCount />).findByText('2 agents')).toBeInTheDocument();
  });

  it('render from the store given', async () => {
    expect(
      await renderAgents(<AgentCount />, { ...agentsFixture(), agents: [] }).findByText('0 agents'),
    ).toBeInTheDocument();
  });

  it('record each call answered from the store', async () => {
    const calls = recordCalls(agentsFixture());
    await expect((await fetch(`${BASE}/v1/agent/helper`)).json()).resolves.toMatchObject({ agent: { name: 'Helper' } });
    expect(calls.map(({ url }) => url)).toEqual([`${BASE}/v1/agent/helper`]);
  });

  it('render from the extension rules server', async () => {
    expect(await renderRules(<RuleCount />).findByText('2 rules')).toBeInTheDocument();
  });

  it('render from the outside accounts server', async () => {
    expect(await renderAccounts(<ConnectionCount />).findByText('1 connections')).toBeInTheDocument();
  });
});
