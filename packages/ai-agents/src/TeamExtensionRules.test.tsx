// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { LAB, MAIL, NOT_ADMIN, rulesFixture, SEARCH, STUDIO } from './extensionRules.mocks';
import { RULE_LABELS, TeamExtensionRules } from './TeamExtensionRules';
import { renderRules } from './testing.mocks';

const SEARCH_LABEL = 'Web search';
const MAIL_LABEL = 'Email';
const RULES_LIST = 'Extensions the team’s agents may use';

const section = (teamId: string, admin: boolean): ReactElement => (
  <TeamExtensionRules teamId={teamId} teamName='' admin={admin} roles={[]} assignable={[]} />
);

describe('TeamExtensionRules', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows an admin each extension the server runs with the team’s rule, up to each person where it has none', async () => {
    const view = renderRules(section(LAB, true));
    expect(await view.findByLabelText(SEARCH_LABEL)).toHaveValue('off');
    expect(view.getByLabelText(MAIL_LABEL)).toHaveValue('user');
    expect(view.getByLabelText('Calendar')).toHaveValue('user');
    expect(view.getByText('Search the web')).toBeInTheDocument();
  });

  it('makes the team’s first rule about an extension, then turns the one it has', async () => {
    const store = rulesFixture();
    const user = userEvent.setup();
    const view = renderRules(section(LAB, true), store);
    await user.selectOptions(await view.findByLabelText(MAIL_LABEL), 'on');
    await vi.waitFor(() => {
      expect(store.rules.at(-1)).toMatchObject({ team_id: LAB, extension_id: MAIL, rule: 'on' });
    });
    await user.selectOptions(view.getByLabelText(SEARCH_LABEL), 'user');
    await vi.waitFor(() => {
      expect(rowOf(store.rules, 'rule-search').rule).toBe('user');
    });
    expect(store.rules).toHaveLength(3);
  });

  it('turns every rule about an extension, so a stricter one left behind does not still count', async () => {
    const store = rulesFixture();
    store.rules.push({ ...rowOf(store.rules, 'rule-search'), id: 'rule-search-again', rule: 'on' });
    const user = userEvent.setup();
    const view = renderRules(section(LAB, true), store);
    expect(await view.findByLabelText(SEARCH_LABEL)).toHaveValue('off');
    await user.selectOptions(view.getByLabelText(SEARCH_LABEL), 'on');
    await vi.waitFor(() => {
      expect(store.rules.filter(({ extension_id: id }) => id === SEARCH).map(({ rule }) => rule)).toEqual(['on', 'on']);
    });
  });

  it('shows a member the team’s rules in words, with nothing to change', async () => {
    const view = renderRules(section(STUDIO, false));
    const list = await view.findByRole('list', { name: RULES_LIST });
    expect(list).toHaveTextContent(`${MAIL_LABEL}${RULE_LABELS.on}`);
    expect(list).toHaveTextContent(`${SEARCH_LABEL}${RULE_LABELS.user}Search the web`);
    expect(view.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('says why the server refused a rule', async () => {
    const user = userEvent.setup();
    const view = renderRules(section(STUDIO, true));
    await user.selectOptions(await view.findByLabelText(SEARCH_LABEL), 'off');
    expect(await view.findByText(NOT_ADMIN)).toBeInTheDocument();
  });
});
