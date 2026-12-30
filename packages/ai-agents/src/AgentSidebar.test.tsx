// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { useRouter } from 'next/navigation.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { AGENT_ID, agentsFixture } from './agents.mocks';
import { AGENT_ENDPOINT } from './agentsApi';
import { AgentSidebar } from './AgentSidebar';
import { renderAgents, renderAgentsFailing } from './testing.mocks';

const PICKER = 'Agent';

describe('AgentSidebar', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('chooses the agent shown among the user’s, and opens another’s page', async () => {
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ ...vi.mocked(useRouter)(), push });
    const user = userEvent.setup();
    const view = renderAgents(<AgentSidebar agentId={AGENT_ID} />);
    const picker = view.getByLabelText(PICKER);
    await vi.waitFor(() => {
      expect(picker).toHaveValue(AGENT_ID);
    });
    await user.selectOptions(picker, 'Helper');
    expect(push).toHaveBeenCalledWith('/agents/helper');
  });

  it('changes the rotation the agent thinks with, guarded by the agent as loaded', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentSidebar agentId={AGENT_ID} />, store);
    const rotation = await view.findByLabelText('Thinks with');
    await vi.waitFor(() => {
      expect(rotation).toHaveValue('fast');
    });
    await user.selectOptions(rotation, 'The default models');
    await vi.waitFor(() => {
      expect(rowOf(store.agents, AGENT_ID).rotation_id).toBeNull();
    });
  });

  it('offers cloning the agent and saving it as a file among its functions', async () => {
    const view = renderAgents(<AgentSidebar agentId={AGENT_ID} />);
    expect(await view.findByRole('button', { name: 'Clone it' })).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Save as a file' })).toBeInTheDocument();
  });

  it('links making an agent, changing this one and all of them', () => {
    const view = renderAgents(<AgentSidebar agentId={AGENT_ID} />);
    expect(view.getByRole('link', { name: 'New agent' })).toHaveAttribute('href', '/agents');
    expect(view.getByRole('link', { name: 'Change or delete it' })).toHaveAttribute('href', '#details');
    expect(view.getByRole('link', { name: 'All agents' })).toHaveAttribute('href', '/agents');
  });

  it('says when the agents could not be read, and reads them again', async () => {
    const user = userEvent.setup();
    const { view, recover } = renderAgentsFailing(<AgentSidebar agentId={AGENT_ID} />, AGENT_ENDPOINT);
    expect(await view.findByRole('alert')).toHaveTextContent('Your agents could not be loaded.');
    recover();
    await user.click(view.getByRole('button', { name: 'Try again' }));
    expect(await view.findByRole('option', { name: 'Helper' })).toBeInTheDocument();
  });
});
