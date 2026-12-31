// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { NOT_ITS_USER, AgentAccounts, NO_ACCOUNTS_SERVER, usesAccounts } from './AgentAccounts';
import { ACCOUNTS_AGENT, ACCOUNTS_ME, accountsFixture, HOME_MAIL, WORK_DRIVE, WORK_MAIL } from './agentAccounts.mocks';
import { renderAccounts, renderAgents } from './testing.mocks';

const WORK = 'Google: ada@work.example';
const HOME = 'Google: ada@home.example';
const CONNECTED = 'Connected accounts';
const CONNECTION = 'connection-work';

describe('usesAccounts', () => {
  it('says which accounts the agent uses, by the providers with connections', () => {
    expect(usesAccounts([])).toBe('It uses its user’s accounts, at each provider the one last signed in with.');
    const connection = rowOf(accountsFixture().connections, CONNECTION);
    expect(usesAccounts([connection, { ...connection, id: 'again' }])).toBe(
      'At Google it uses only the accounts connected here; elsewhere its user’s account last signed in with.',
    );
  });
});

describe('AgentAccounts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the agent’s connections and offers its user their other accounts', async () => {
    const view = renderAccounts(<AgentAccounts agentId={ACCOUNTS_AGENT} ownerId={ACCOUNTS_ME} />);
    const list = await view.findByRole('list', { name: CONNECTED });
    expect(list).toHaveTextContent(WORK);
    const options = within(view.getByLabelText('Account'))
      .getAllByRole('option')
      .map(({ textContent }) => textContent);
    expect(options).toEqual(['Choose one of your accounts', HOME, 'Microsoft: ada@contoso.example']);
  });

  it('connects a second account at the same provider, then disconnects the first', async () => {
    const store = accountsFixture();
    const user = userEvent.setup();
    const view = renderAccounts(<AgentAccounts agentId={ACCOUNTS_AGENT} ownerId={ACCOUNTS_ME} />, store);
    await user.click(await view.findByRole('button', { name: 'Connect' }));
    expect(view.getByText('Choose an account to connect.')).toBeInTheDocument();
    await user.selectOptions(view.getByLabelText('Account'), HOME_MAIL);
    await user.click(view.getByRole('button', { name: 'Connect' }));
    expect(await view.findByRole('button', { name: `Disconnect ${HOME}` })).toBeInTheDocument();
    expect(store.connections.map(({ identity_id: identityId }) => identityId)).toEqual([WORK_MAIL, HOME_MAIL]);
    await user.click(view.getByRole('button', { name: `Disconnect ${WORK}` }));
    await vi.waitFor(() => {
      expect(store.connections.map(({ identity_id: identityId }) => identityId)).toEqual([HOME_MAIL]);
    });
  });

  it('marks a paused account, and names one the viewer can’t see by its provider', async () => {
    const store = accountsFixture();
    const work = rowOf(store.connections, CONNECTION);
    store.connections.push(
      { ...work, id: 'connection-drive', identity_id: WORK_DRIVE, provider: 'microsoft' },
      { ...work, id: 'connection-gone', identity_id: 'identity-gone', provider: 'github' },
    );
    const view = renderAccounts(<AgentAccounts agentId={ACCOUNTS_AGENT} ownerId={ACCOUNTS_ME} />, store);
    const list = await view.findByRole('list', { name: CONNECTED });
    expect(list).toHaveTextContent('Paused: its tools are refused there until it is resumed.');
    expect(list).toHaveTextContent('Github: an account you can’t see, or one unlinked');
  });

  it('offers someone other than the agent’s user nothing to connect', async () => {
    const view = renderAccounts(<AgentAccounts agentId={ACCOUNTS_AGENT} ownerId='u-someone' />);
    expect(await view.findByText(NOT_ITS_USER)).toBeInTheDocument();
    expect(view.queryByRole('form', { name: 'Connect an account' })).not.toBeInTheDocument();
  });

  it('says so on a server without outside accounts', async () => {
    const view = renderAgents(<AgentAccounts agentId={ACCOUNTS_AGENT} ownerId={ACCOUNTS_ME} />);
    expect(await view.findByText(NO_ACCOUNTS_SERVER)).toBeInTheDocument();
  });
});
