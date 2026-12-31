// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { loaded, TestWrapper, testConfig } from 'zephyrex/testing';
import { type Call, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import {
  chooseExtension,
  choiceOf,
  extensionTitle,
  isExtensionRule,
  ruleExtension,
  ruleOf,
  useChoiceChange,
  useExtensionChoices,
  useTeamExtensionRules,
  useTeamRuleChange,
} from './extensionRulesApi';
import {
  choiceOfMine,
  LAB,
  MAIL,
  ME,
  ruleOfTeam,
  rulesFixture,
  rulesHandlers,
  RULES_VERSION,
  SEARCH,
  STUDIO,
} from './extensionRules.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const LOADED = `"${RULES_VERSION}"`;
const SEARCH_RULE = 'rule-search';
const MAIL_CHOICE = 'choice-mail';

describe('the extension rules API', () => {
  let store = rulesFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    store = rulesFixture();
    const recorded = recordingFetch(rulesHandlers(store));
    vi.stubGlobal('fetch', vi.fn(recorded.fetch));
    calls = recorded.calls;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads one team’s rules, every team’s the user can read, and the user’s own choices', async () => {
    const lab = await loaded(() => useTeamExtensionRules(LAB));
    expect(lab.map(({ id }) => id)).toEqual([SEARCH_RULE]);
    const every = await loaded(() => useTeamExtensionRules());
    expect(every.map(({ id }) => id)).toEqual([SEARCH_RULE, 'rule-mail']);
    const mine = await loaded(() => useExtensionChoices());
    expect(mine.map(({ id }) => id)).toEqual([MAIL_CHOICE]);
  });

  it('makes a team’s first rule and the user’s first choice, then changes each guarded by the row as loaded', async () => {
    await expect(ruleExtension(client, LAB, MAIL, 'on')).resolves.toMatchObject({
      team_id: LAB,
      extension_id: MAIL,
      rule: 'on',
    });
    await expect(chooseExtension(client, ME, SEARCH, false)).resolves.toMatchObject({
      user_id: ME,
      extension_id: SEARCH,
      enabled: false,
    });
    const rule = renderHook(() => useTeamRuleChange(LAB), { wrapper: TestWrapper }).result;
    await expect(rule.current.save(rowOf(store.rules, SEARCH_RULE), { rule: 'user' })).resolves.toBe(true);
    expect(rowOf(store.rules, SEARCH_RULE).rule).toBe('user');
    const choice = renderHook(() => useChoiceChange(), { wrapper: TestWrapper }).result;
    await expect(choice.current.save(rowOf(store.choices, MAIL_CHOICE), { enabled: true })).resolves.toBe(true);
    expect(rowOf(store.choices, MAIL_CHOICE).enabled).toBe(true);
    expect(writesOf(calls)).toEqual([
      [
        'POST',
        '/v1/team-extension',
        JSON.stringify({ team_extension: { team_id: LAB, extension_id: MAIL, rule: 'on' } }),
        null,
      ],
      [
        'POST',
        '/v1/user-extension',
        JSON.stringify({ user_extension: { user_id: ME, extension_id: SEARCH, enabled: false } }),
        null,
      ],
      ['PUT', '/v1/team-extension/rule-search', JSON.stringify({ team_extension: { rule: 'user' } }), LOADED],
      ['PUT', '/v1/user-extension/choice-mail', JSON.stringify({ user_extension: { enabled: true } }), LOADED],
    ]);
  });

  it('is refused a rule for a team the user does not administer, as the server refuses it', async () => {
    await expect(ruleExtension(client, STUDIO, SEARCH, 'off')).rejects.toMatchObject({ status: 403 });
    expect(store.rules).toHaveLength(2);
  });

  it('reads the rule and the choice that count, the stricter of two winning', () => {
    const off = ruleOfTeam('a', LAB, MAIL, 'off');
    const on = ruleOfTeam('b', LAB, MAIL, 'on');
    const left = ruleOfTeam('c', LAB, MAIL, 'user');
    expect(ruleOf([])).toBe('user');
    expect(ruleOf([left])).toBe('user');
    expect(ruleOf([left, on])).toBe('on');
    expect(ruleOf([on, off])).toBe('off');
    expect(choiceOf([])).toBe(true);
    expect(choiceOf([choiceOfMine('d', MAIL, true)])).toBe(true);
    expect(choiceOf([choiceOfMine('d', MAIL, true), choiceOfMine('e', MAIL, false)])).toBe(false);
  });

  it('names an extension as a heading, and tells a rule from anything else', () => {
    expect(extensionTitle('web_search')).toBe('Web search');
    expect(extensionTitle('email')).toBe('Email');
    expect(isExtensionRule('user')).toBe(true);
    expect(isExtensionRule('maybe')).toBe(false);
  });
});
