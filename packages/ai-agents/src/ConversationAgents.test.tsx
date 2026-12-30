// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nth } from 'zephyrex/testing';
import { rowOf } from 'zephyrex/testing/msw';
import { AGENT_ID, agentsFixture } from './agents.mocks';
import { AGENT_ENDPOINT, CONVERSATION_AGENT_ENDPOINT } from './agentsApi';
import { ConversationAgents, ConversationAgentsSlot } from './ConversationAgents';
import { renderAgents, renderAgentsFailing } from './testing.mocks';

const CHAT = 'plans';
const PICKER = 'Add an agent';
const HERE = 'Agents here';
const ADD = 'Add';

describe('ConversationAgents', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the agents in the chat, each linked to its page, and offers only the others', async () => {
    const view = renderAgents(<ConversationAgents conversationId={CHAT} />);
    const here = await view.findByRole('list', { name: HERE });
    expect(await view.findByRole('link', { name: 'Scribe' })).toHaveAttribute('href', `/agents/${AGENT_ID}`);
    expect(here).toHaveTextContent('Scribe');
    expect(await view.findByRole('option', { name: 'Helper' })).toBeInTheDocument();
    expect(view.queryByRole('option', { name: 'Scribe' })).not.toBeInTheDocument();
  });

  it('adds an agent that answers every message, then removes it', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<ConversationAgents conversationId={CHAT} />, store);
    await view.findByRole('list', { name: HERE });
    await user.selectOptions(await view.findByLabelText(PICKER), 'Helper');
    await user.click(view.getByLabelText('It answers every message'));
    await user.click(view.getByRole('button', { name: ADD }));
    await vi.waitFor(() => {
      expect(store.seats.find(({ agent_id: agent }) => agent === 'helper')).toMatchObject({
        conversation_id: CHAT,
        active: true,
        auto_respond: true,
      });
    });
    expect(await view.findByRole('link', { name: 'Helper' })).toBeInTheDocument();
    await user.click(nth(view.getAllByRole('button', { name: 'Remove' }), -1));
    await vi.waitFor(() => {
      expect(store.seats.map(({ id }) => id)).toEqual(['seat-1']);
    });
  });

  it('asks for an agent before adding one', async () => {
    const user = userEvent.setup();
    const view = renderAgents(<ConversationAgents conversationId={CHAT} />);
    await view.findByRole('list', { name: HERE });
    await user.click(view.getByRole('button', { name: ADD }));
    expect(await view.findByText('Choose an agent.')).toBeInTheDocument();
  });

  it('turns an agent’s answering on here', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<ConversationAgents conversationId={CHAT} />, store);
    await user.click(await view.findByLabelText('Answers every message'));
    await vi.waitFor(() => {
      expect(rowOf(store.seats, 'seat-1').auto_respond).toBe(true);
    });
  });

  it('says no agent is here, and names a seated agent the user can no longer see', async () => {
    const empty = renderAgents(<ConversationAgents conversationId='notes' />);
    expect(await empty.findByText('None of the agents you can see takes part in this conversation.')).toBeInTheDocument();
    empty.unmount();
    const store = agentsFixture();
    store.agents = store.agents.filter(({ id }) => id !== AGENT_ID);
    const view = renderAgents(<ConversationAgents conversationId={CHAT} />, store);
    expect(await view.findByText('An agent you can no longer see')).toBeInTheDocument();
  });

  it('says when the agents here could not be read, and reads them again', async () => {
    const user = userEvent.setup();
    const { view, recover } = renderAgentsFailing(<ConversationAgents conversationId={CHAT} />, CONVERSATION_AGENT_ENDPOINT);
    expect(await view.findByRole('alert')).toHaveTextContent('The agents here could not be loaded.');
    expect(view.getByRole('button', { name: ADD })).toBeDisabled();
    recover();
    await user.click(view.getByRole('button', { name: 'Try again' }));
    expect(await view.findByRole('list', { name: HERE })).toBeInTheDocument();
    expect(view.getByRole('button', { name: ADD })).toBeEnabled();
  });
});

describe('ConversationAgents while the user’s agents can’t be read', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says so with a retry, names a seat only as an agent, and offers none until they load', async () => {
    const user = userEvent.setup();
    const { view, recover } = renderAgentsFailing(<ConversationAgents conversationId={CHAT} />, AGENT_ENDPOINT);
    expect(await view.findByRole('alert')).toHaveTextContent('Your agents could not be loaded.');
    expect(await view.findByRole('list', { name: HERE })).toHaveTextContent('An agent');
    expect(view.queryByText('An agent you can no longer see')).toBeNull();
    expect(view.queryByRole('option', { name: 'Helper' })).toBeNull();
    expect(view.getByRole('button', { name: ADD })).toBeDisabled();
    recover();
    await user.click(view.getByRole('button', { name: 'Try again' }));
    expect(await view.findByRole('link', { name: 'Scribe' })).toBeInTheDocument();
    expect(view.getByRole('option', { name: 'Helper' })).toBeInTheDocument();
    expect(view.getByRole('button', { name: ADD })).toBeEnabled();
  });
});

describe('ConversationAgentsSlot', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the agents card for the page’s conversation, and nothing without one', async () => {
    const view = renderAgents(<ConversationAgentsSlot pageProps={{ conversationId: CHAT }} />);
    expect(await view.findByText('Agents')).toBeInTheDocument();
    expect(await view.findByRole('list', { name: HERE })).toBeInTheDocument();
    view.unmount();
    const none = renderAgents(<ConversationAgentsSlot pageProps={{}} />);
    expect(none.queryByText('Agents')).toBeNull();
    expect(none.queryByRole('form', { name: 'Seat an agent here' })).toBeNull();
  });
});
