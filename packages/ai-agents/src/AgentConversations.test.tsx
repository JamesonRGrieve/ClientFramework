// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { PROMPT_ENDPOINT } from '@zephyrex/ai-prompts';
import { AgentConversations, conversationName, ownStyleName } from './AgentConversations';
import { AGENT_ID, agentsFixture } from './agents.mocks';
import { CONVERSATION_AGENT_ENDPOINT } from './agentsApi';
import { renderAgents, renderAgentsFailing } from './testing.mocks';

const JOIN = 'Join';
const PICKER = 'Join a conversation';
const OWN_STYLE = 'Its own style here';
const NO_OWN = 'No prompt of its own';
const UNSEEN = 'A prompt you can no longer see';

describe('conversationName', () => {
  it('names a group chat by its name, and one without', () => {
    expect(conversationName({ name: 'Plans', is_group_chat: true })).toBe('Plans');
    expect(conversationName({ name: '', is_group_chat: true })).toBe('Untitled chat');
    expect(conversationName({ name: null, is_group_chat: false })).toBe('Direct conversation');
    expect(conversationName(undefined)).toBe('A conversation you can no longer see');
  });
});

describe('ownStyleName', () => {
  const prompts = [
    { id: 'style', name: 'House style' },
    { id: 'blank', name: null },
  ];

  it('names none, a listed prompt, an untitled one, and one the user cannot see', () => {
    expect(ownStyleName(null, prompts)).toBe(NO_OWN);
    expect(ownStyleName(undefined, prompts)).toBe(NO_OWN);
    expect(ownStyleName('style', prompts)).toBe('House style');
    expect(ownStyleName('blank', prompts)).toBe('Untitled prompt');
    expect(ownStyleName('hidden', prompts)).toBe(UNSEEN);
  });

  it('says no more than that a prompt is its own until the prompts have loaded', () => {
    expect(ownStyleName('hidden', undefined)).toBe('A prompt of its own');
    expect(ownStyleName(null, undefined)).toBe(NO_OWN);
  });
});

describe('AgentConversations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the conversations it is in, and offers only the others', async () => {
    const view = renderAgents(<AgentConversations agentId={AGENT_ID} />);
    expect(await view.findByRole('list', { name: 'Its conversations' })).toHaveTextContent('Engine plans');
    expect(await view.findByRole('option', { name: 'Notes' })).toBeInTheDocument();
    expect(view.queryByRole('option', { name: 'Engine plans' })).not.toBeInTheDocument();
    expect(view.getByLabelText('Takes part')).toBeChecked();
    expect(view.getByLabelText('Answers every message')).not.toBeChecked();
  });

  it('makes it answer every message, and leaves', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentConversations agentId={AGENT_ID} />, store);
    await user.click(await view.findByLabelText('Answers every message'));
    await vi.waitFor(() => {
      expect(rowOf(store.seats, 'seat-1').auto_respond).toBe(true);
    });
    await user.click(view.getByRole('button', { name: 'Leave' }));
    expect(await view.findByText('It takes part in no conversations.')).toBeInTheDocument();
  });

  it('sets how it answers here, and puts it back as it usually does', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentConversations agentId={AGENT_ID} />, store);
    const style = await view.findByLabelText('How it answers here');
    expect(style).toHaveValue('');
    await user.selectOptions(style, 'In simple words');
    await vi.waitFor(() => {
      expect(rowOf(store.seats, 'seat-1').response_style).toBe('simple');
    });
    await user.selectOptions(style, 'As it usually does');
    await vi.waitFor(() => {
      expect(rowOf(store.seats, 'seat-1').response_style).toBeNull();
    });
  });

  it('gives it a style prompt of its own here, and takes it away', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentConversations agentId={AGENT_ID} />, store);
    const own = await view.findByLabelText(OWN_STYLE);
    expect(own).toHaveValue('');
    await user.selectOptions(own, await view.findByRole('option', { name: 'Brief' }));
    await vi.waitFor(() => {
      expect(rowOf(store.seats, 'seat-1').prompt_id).toBe('brief');
    });
    await user.selectOptions(own, NO_OWN);
    await vi.waitFor(() => {
      expect(rowOf(store.seats, 'seat-1').prompt_id).toBeNull();
    });
  });

  it('keeps a style prompt the user can no longer see, saying so', async () => {
    const store = agentsFixture();
    store.seats = store.seats.map((seat) => ({ ...seat, prompt_id: 'hidden' }));
    const view = renderAgents(<AgentConversations agentId={AGENT_ID} />, store);
    await vi.waitFor(() => {
      expect(view.getByLabelText(OWN_STYLE)).toHaveValue('hidden');
    });
    expect(view.getByRole('option', { name: UNSEEN })).toBeInTheDocument();
  });

  it('joins the conversation chosen, asking for one first', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentConversations agentId={AGENT_ID} />, store);
    await vi.waitFor(() => {
      expect(view.getByRole('button', { name: JOIN })).toBeEnabled();
    });
    await user.click(view.getByRole('button', { name: JOIN }));
    expect(await view.findByRole('alert')).toHaveTextContent('Choose a conversation.');
    await user.selectOptions(view.getByLabelText(PICKER), await view.findByRole('option', { name: 'Notes' }));
    await user.click(view.getByLabelText('Answer every message'));
    await user.click(view.getByRole('button', { name: JOIN }));
    await vi.waitFor(() => {
      expect(store.seats.at(-1)).toMatchObject({ conversation_id: 'notes', active: true, auto_respond: true });
    });
    expect(view.getByLabelText(PICKER)).toHaveValue('');
  });
});

describe('AgentConversations when the prompts fail to load', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the seat’s own prompt without saying the user can no longer see it', async () => {
    const store = agentsFixture();
    store.seats = store.seats.map((seat) => ({ ...seat, prompt_id: 'brief' }));
    const { view } = renderAgentsFailing(<AgentConversations agentId={AGENT_ID} />, PROMPT_ENDPOINT, store);
    await vi.waitFor(() => {
      expect(view.getByLabelText(OWN_STYLE)).toHaveValue('brief');
    });
    expect(view.getByRole('option', { name: 'A prompt of its own' })).toBeInTheDocument();
    expect(view.queryByRole('option', { name: UNSEEN })).not.toBeInTheDocument();
  });
});

describe('AgentConversations when its seats fail to load', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says so with a retry, and seats it nowhere until they load', async () => {
    const user = userEvent.setup();
    const { view, recover } = renderAgentsFailing(<AgentConversations agentId={AGENT_ID} />, CONVERSATION_AGENT_ENDPOINT);
    expect(await view.findByRole('alert')).toHaveTextContent('Its conversations could not be loaded.');
    expect(view.getByRole('button', { name: JOIN })).toBeDisabled();
    recover();
    await user.click(view.getByRole('button', { name: 'Try again' }));
    expect(await view.findByRole('list', { name: 'Its conversations' })).toBeInTheDocument();
    expect(view.getByRole('button', { name: JOIN })).toBeEnabled();
  });
});
