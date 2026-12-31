// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, type RenderResult, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { fetchFrom, rowOf } from 'zephyrex/testing/msw';
import { AgentKeys, keyExpiry, NO_KEYS_SERVER, STALE_AGENT_KEY } from './AgentKeys';
import type { AgentKey } from './agentKeysApi';
import { AGENT_ID, agentHandlers, agentKeyHandlers, MOCK_KEY_PREFIX } from './agents.mocks';
import { renderAgents } from './testing.mocks';

const KEY_NAME = 'Key name';
const ISSUE_KEY = 'Issue key';
const HTTP_UNPROCESSABLE = 422;
const YOUR_KEYS = 'Your keys for this agent';
const NIGHTLY = 'Nightly report';
const LIMIT = `agent:${AGENT_ID}`;
const FIRST_KEY = `${MOCK_KEY_PREFIX}1`;

/** A key of the user's: `limited_to` the agent's own unless named. */
const key = (id: string, name: string, limitedTo: string | null = LIMIT): AgentKey => ({
  id,
  name,
  created_at: '2026-12-01T09:00:00',
  updated_at: '2026-12-01T09:00:00.000001',
  limited_to: limitedTo,
});

/** Renders the agent's keys over a server running API keys, holding `keys`. */
const renderKeys = (keys: AgentKey[], onIssue?: (body: string) => Response | undefined): RenderResult => {
  const answer = fetchFrom([...agentKeyHandlers(keys), ...agentHandlers()]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = new Request(input instanceof Request ? input : String(input), init);
      if (onIssue !== undefined && request.url.endsWith('/issue')) {
        const refused = onIssue(await request.clone().text());
        if (refused !== undefined) {
          return refused;
        }
      }
      return answer(request);
    }),
  );
  return render(
    <TestWrapper>
      <AgentKeys agentId={AGENT_ID} />
    </TestWrapper>,
  );
};

describe('keyExpiry', () => {
  it('is the end of the chosen day, or none', () => {
    expect(keyExpiry('')).toBeUndefined();
    expect(new Date(keyExpiry('2026-12-31') ?? '').getDate()).toBe(31);
  });
});

describe('AgentKeys', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says no program can ask the agent on a server without API keys, and asks it for none', async () => {
    const view = renderAgents(<AgentKeys agentId={AGENT_ID} />);
    expect(await view.findByText(NO_KEYS_SERVER)).toBeInTheDocument();
    expect(view.queryByRole('button', { name: ISSUE_KEY })).not.toBeInTheDocument();
  });

  it('lists only the live keys limited to this agent', async () => {
    const view = renderKeys([
      key('k1', NIGHTLY),
      key('k2', 'Deploy', null),
      key('k3', 'Other agent', 'agent:clerk'),
      { ...key('k4', 'Gone'), is_revoked: true },
    ]);
    const list = await view.findByRole('list', { name: YOUR_KEYS });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText(NIGHTLY)).toBeInTheDocument();
  });

  it('issues a key limited to the agent, shows it once with the call a program makes, then lists it', async () => {
    const keys: AgentKey[] = [];
    let sent = '';
    const user = userEvent.setup();
    const view = renderKeys(keys, (body) => {
      sent = body;
      return undefined;
    });
    expect(await view.findByText('You have no keys for this agent.')).toBeInTheDocument();
    await user.type(view.getByLabelText(KEY_NAME), NIGHTLY);
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    const notice = await view.findByRole('status');
    expect(within(notice).getByText(FIRST_KEY)).toBeInTheDocument();
    expect(notice).toHaveTextContent(`POST ${testConfig.server.baseUrl}/v1/agent/${AGENT_ID}/ask`);
    expect(notice).toHaveTextContent('X-API-Key');
    expect(JSON.parse(sent)).toEqual({ name: NIGHTLY, limited_to: LIMIT });
    expect(await view.findByRole('list', { name: YOUR_KEYS })).toHaveTextContent(NIGHTLY);
    await user.click(within(notice).getByRole('button', { name: 'Done' }));
    expect(view.queryByText(FIRST_KEY)).not.toBeInTheDocument();
  });

  it('asks for a name before issuing, and shows why the server refused one', async () => {
    const user = userEvent.setup();
    const view = renderKeys([], () =>
      Response.json(
        { detail: "A key can't be limited to that: name a record you may change, as agent:<id>" },
        { status: HTTP_UNPROCESSABLE },
      ),
    );
    await user.click(await view.findByRole('button', { name: ISSUE_KEY }));
    expect(view.getByText('Name the key so you can recognise it later.')).toBeInTheDocument();
    await user.type(view.getByLabelText(KEY_NAME), NIGHTLY);
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    expect(await view.findByText(/can't be limited to that/u)).toBeInTheDocument();
    expect(view.queryByRole('status')).not.toBeInTheDocument();
  });

  it('rotates a key into a new one still limited to the agent, and revokes one', async () => {
    const keys = [key('k1', NIGHTLY), key('k2', 'Spare')];
    const user = userEvent.setup();
    const view = renderKeys(keys);
    await user.click(await view.findByRole('button', { name: 'Rotate Nightly report' }));
    expect(await view.findByText(FIRST_KEY)).toBeInTheDocument();
    expect(rowOf(keys, 'k1').is_revoked).toBe(true);
    expect(keys.at(-1)).toMatchObject({ name: NIGHTLY, limited_to: LIMIT });
    await user.click(view.getByRole('button', { name: 'Revoke Spare' }));
    await vi.waitFor(() => {
      expect(rowOf(keys, 'k2').is_revoked).toBe(true);
    });
    await vi.waitFor(() => {
      expect(view.queryByRole('button', { name: 'Revoke Spare' })).not.toBeInTheDocument();
    });
  });

  it('replaces nothing when the key changed since it was read, and says so', async () => {
    const keys = [key('k1', NIGHTLY)];
    const user = userEvent.setup();
    const view = renderKeys(keys);
    const rotate = await view.findByRole('button', { name: 'Rotate Nightly report' });
    rowOf(keys, 'k1').updated_at = '2026-12-02T09:00:00.000001';
    await user.click(rotate);
    expect(await view.findByText(STALE_AGENT_KEY)).toBeInTheDocument();
    expect(keys).toHaveLength(1);
    expect(rowOf(keys, 'k1').is_revoked).toBeUndefined();
  });
});
