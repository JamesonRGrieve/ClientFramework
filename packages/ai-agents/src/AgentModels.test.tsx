// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { AgentModels } from './AgentModels';
import { AGENT_ID, agentsFixture } from './agents.mocks';
import { renderAgents } from './testing.mocks';

const CLOUD = 'Cloud (gpt-5)';
const LOCAL = 'Local box';

describe('AgentModels', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows how the agent uses each model the user sees, and what it thinks on', async () => {
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId='fast' />);
    expect(await view.findByLabelText(CLOUD)).toHaveValue('off');
    expect(view.getByLabelText(LOCAL)).toHaveValue('rotation');
    expect(await view.findByText('It thinks on its rotation, Fast models. One model is off for it.')).toBeInTheDocument();
  });

  it('pins a model, then puts it back as its rotation says by removing the link', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId='fast' />, store);
    await user.selectOptions(await view.findByLabelText(LOCAL), 'pinned');
    await vi.waitFor(() => {
      expect(store.models.at(-1)).toMatchObject({ provider_instance_id: 'local', enabled: true });
    });
    expect(
      await view.findByText('It thinks only on its pinned models, in the order pinned: Local box. One model is off for it.'),
    ).toBeInTheDocument();
    await user.selectOptions(view.getByLabelText(LOCAL), 'rotation');
    await vi.waitFor(() => {
      expect(store.models.map(({ id }) => id)).toEqual(['pia-cloud']);
    });
  });

  it('turns a model switched off for the agent into a pin on the same link', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId={null} />, store);
    await user.selectOptions(await view.findByLabelText(CLOUD), 'pinned');
    await vi.waitFor(() => {
      expect(rowOf(store.models, 'pia-cloud').enabled).toBe(true);
    });
    expect(store.models).toHaveLength(1);
  });

  it('says an agent with no rotation and no pins thinks on nothing, and lets a link to a model no longer seen be removed', async () => {
    const store = { ...agentsFixture(), instances: [] };
    const user = userEvent.setup();
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId={null} />, store);
    expect(await view.findByText('A model you can no longer see: off for this agent')).toBeInTheDocument();
    expect(
      view.getByText(
        'It has no models to think on, so its turns fail: choose a rotation it thinks with, or pin a model. One model is off for it.',
      ),
    ).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Remove' }));
    expect(await view.findByText('No models you can see to pin or switch off.')).toBeInTheDocument();
  });

  it('says a pinned agent whose every pin is switched off for everyone cannot think', async () => {
    const store = agentsFixture();
    store.instances = store.instances.map((instance) => ({ ...instance, enabled: instance.id !== 'local' }));
    store.models = [{ ...rowOf(store.models, 'pia-cloud'), id: 'pia-local', provider_instance_id: 'local', enabled: true }];
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId='fast' />, store);
    expect(await view.findByText('Switched off for everyone: no agent thinks on it.')).toBeInTheDocument();
    expect(
      view.getByText(
        'Every model it is pinned to is switched off for everyone, so its turns fail until one is switched on or another is pinned.',
      ),
    ).toBeInTheDocument();
  });

  it('reads two links to one model as off, and puts both back as its rotation says', async () => {
    const store = agentsFixture();
    store.models = [...store.models, { ...rowOf(store.models, 'pia-cloud'), id: 'pia-again', enabled: true }];
    const user = userEvent.setup();
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId='fast' />, store);
    expect(await view.findByLabelText(CLOUD)).toHaveValue('off');
    expect(view.getByText('It thinks on its rotation, Fast models. One model is off for it.')).toBeInTheDocument();
    await user.selectOptions(view.getByLabelText(CLOUD), 'rotation');
    await vi.waitFor(() => {
      expect(store.models).toEqual([]);
    });
  });

  it('turns every link to a model pinned when it is pinned, so none left off wins', async () => {
    const store = agentsFixture();
    store.models = [{ ...rowOf(store.models, 'pia-cloud'), id: 'pia-again', enabled: true }, ...store.models];
    const user = userEvent.setup();
    const view = renderAgents(<AgentModels agentId={AGENT_ID} rotationId='fast' />, store);
    await user.selectOptions(await view.findByLabelText(CLOUD), 'pinned');
    await vi.waitFor(() => {
      expect(store.models.map(({ enabled }) => enabled)).toEqual([true, true]);
    });
  });
});
