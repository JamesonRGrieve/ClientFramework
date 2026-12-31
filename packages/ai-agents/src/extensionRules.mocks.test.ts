// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import { LAB, MAIL, rulesFixture, rulesHandlers, RULES_VERSION, SEARCH, STUDIO } from './extensionRules.mocks';

const BASE = 'http://mock.test';
const HTTP_FORBIDDEN = 403;
const HTTP_CREATED = 201;
const HTTP_OK = 200;

const send = async (answer: typeof fetch, method: string, path: string, body: object, ifMatch?: string): Promise<Response> =>
  answer(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(ifMatch === undefined ? {} : { 'If-Match': ifMatch }) },
    body: JSON.stringify(body),
  });

describe('the extension rules mock server', () => {
  it('lists the extensions, the user’s teams, the rules by team and the user’s choices', async () => {
    const answer = fetchFrom(rulesHandlers());
    const extensions = await (await answer(`${BASE}/v1/extension`)).text();
    expect(extensions).toContain('web_search');
    const teams = await (await answer(`${BASE}/v1/team`)).text();
    expect(teams).toContain('Studio');
    const lab = await (await answer(`${BASE}/v1/team-extension?team_id=${LAB}`)).text();
    expect(lab).toContain('rule-search');
    expect(lab).not.toContain('rule-mail');
    const choices = await (await answer(`${BASE}/v1/user-extension`)).text();
    expect(choices).toContain('choice-mail');
  });

  it('lets an admin make and change their team’s rule, and refuses one for another team', async () => {
    const store = rulesFixture();
    const answer = fetchFrom(rulesHandlers(store));
    const made = await send(answer, 'POST', '/v1/team-extension', {
      team_extension: { team_id: LAB, extension_id: MAIL, rule: 'off' },
    });
    expect(made.status).toBe(HTTP_CREATED);
    const changed = await send(
      answer,
      'PUT',
      '/v1/team-extension/rule-search',
      { team_extension: { rule: 'on' } },
      `"${RULES_VERSION}"`,
    );
    expect(changed.status).toBe(HTTP_OK);
    const refused = await Promise.all([
      send(answer, 'POST', '/v1/team-extension', { team_extension: { team_id: STUDIO, extension_id: SEARCH } }),
      send(answer, 'PUT', '/v1/team-extension/rule-mail', { team_extension: { rule: 'off' } }, `"${RULES_VERSION}"`),
    ]);
    expect(refused.map(({ status }) => status)).toEqual([HTTP_FORBIDDEN, HTTP_FORBIDDEN]);
    expect(store.rules.map(({ id, rule }) => [id, rule])).toEqual([
      ['rule-search', 'on'],
      ['rule-mail', 'on'],
      ['team_extension-1', 'off'],
    ]);
  });

  it('records the user’s own choice as theirs', async () => {
    const store = rulesFixture();
    const answer = fetchFrom(rulesHandlers(store));
    const made = await send(answer, 'POST', '/v1/user-extension', { user_extension: { extension_id: SEARCH } });
    expect(made.status).toBe(HTTP_CREATED);
    expect(store.choices.at(-1)).toMatchObject({ user_id: 'u-me', extension_id: SEARCH, enabled: true });
  });
});
