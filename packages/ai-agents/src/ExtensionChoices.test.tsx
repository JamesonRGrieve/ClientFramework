// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { ExtensionChoices, teamsRuling } from './ExtensionChoices';
import { LAB, MAIL, ME, ruleOfTeam, rulesFixture, SEARCH, STUDIO } from './extensionRules.mocks';
import { renderRules } from './testing.mocks';

const SEARCH_LABEL = 'Web search';
const MAIL_LABEL = 'Email';
const TEAMS = [
  { id: LAB, name: 'Lab' },
  { id: STUDIO, name: 'Studio' },
];

describe('teamsRuling', () => {
  it('says which of the user’s teams rule an extension off or on, and leaves out those that leave it to them', () => {
    expect(
      teamsRuling(
        [
          ruleOfTeam('a', LAB, SEARCH, 'off'),
          ruleOfTeam('b', STUDIO, SEARCH, 'user'),
          ruleOfTeam('c', 'team-gone', SEARCH, 'on'),
        ],
        TEAMS,
      ),
    ).toEqual([
      'Lab has it off for its agents, whatever you choose.',
      'A team of yours has it on for its agents, whatever you choose.',
    ]);
    expect(teamsRuling([], TEAMS)).toEqual([]);
  });
});

describe('ExtensionChoices', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows each extension on unless the user switched it off, with what their teams rule', async () => {
    const view = renderRules(<ExtensionChoices />);
    expect(await view.findByRole('checkbox', { name: SEARCH_LABEL })).toBeChecked();
    expect(view.getByRole('checkbox', { name: MAIL_LABEL })).not.toBeChecked();
    expect(view.getByRole('checkbox', { name: 'Calendar' })).toBeChecked();
    expect(view.getByText('Lab has it off for its agents, whatever you choose.')).toBeInTheDocument();
    expect(view.getByText('Studio has it on for its agents, whatever you choose.')).toBeInTheDocument();
  });

  it('records the user’s first choice about an extension, then turns the one they have', async () => {
    const store = rulesFixture();
    const user = userEvent.setup();
    const view = renderRules(<ExtensionChoices />, store);
    await user.click(await view.findByRole('checkbox', { name: SEARCH_LABEL }));
    await vi.waitFor(() => {
      expect(store.choices.at(-1)).toMatchObject({ user_id: ME, extension_id: SEARCH, enabled: false });
    });
    await user.click(view.getByRole('checkbox', { name: MAIL_LABEL }));
    await vi.waitFor(() => {
      expect(rowOf(store.choices, 'choice-mail').enabled).toBe(true);
    });
    expect(store.choices.filter(({ extension_id: id }) => id === MAIL)).toHaveLength(1);
  });

  it('says so when the server runs no extensions', async () => {
    const view = renderRules(<ExtensionChoices />, { ...rulesFixture(), extensions: [] });
    expect(await view.findByText('This server runs no extensions.')).toBeInTheDocument();
  });
});
