// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory server for the extension rules, for the package's tests and stories (never compiled
// into dist): the extensions it runs, the signed-in user and their teams, and the team rules and the
// user's choices as REST tables, each change held to the row's version. A team rule's writes are
// refused (403) for a team the user doesn't administer, as the server refuses them.
import { http, HttpResponse, type RequestHandler } from 'msw';
import type { ServerExtension } from 'zephyrex';
import { restTable } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  TEAM_EXTENSION_ENDPOINT,
  type TeamExtension,
  TeamExtensionSchema,
  USER_EXTENSION_ENDPOINT,
  type UserExtension,
  UserExtensionSchema,
} from './extensionRulesApi';

export const ME = 'u-me';
export const LAB = 'team-lab';
export const STUDIO = 'team-studio';
export const RULES_VERSION = '2026-12-31T09:00:00.000001';
export const SEARCH = 'ext-search';
export const MAIL = 'ext-mail';

/** The extensions the mock server runs, by id, with the names and descriptions the pages show. */
const EXTENSIONS: readonly ServerExtension[] = [
  { id: 'ext-calendar', name: 'calendar', description: 'Events and bookings' },
  { id: SEARCH, name: 'web_search', description: 'Search the web' },
  { id: MAIL, name: 'email', description: null },
];

export interface RulesStore {
  /** The extensions the server runs. */
  extensions: ServerExtension[];
  rules: TeamExtension[];
  choices: UserExtension[];
  /** The teams the user administers; a rule's write for any other is refused. */
  administers: string[];
}

export const ruleOfTeam = (id: string, teamId: string, extensionId: string, rule: TeamExtension['rule']): TeamExtension => ({
  id,
  team_id: teamId,
  extension_id: extensionId,
  rule,
  created_at: RULES_VERSION,
  updated_at: RULES_VERSION,
});

export const choiceOfMine = (id: string, extensionId: string, enabled: boolean): UserExtension => ({
  id,
  user_id: ME,
  extension_id: extensionId,
  enabled,
  created_at: RULES_VERSION,
  updated_at: RULES_VERSION,
});

/** Lab, which the user administers, has web search off; Studio has email on; the user has email off. */
export const rulesFixture = (): RulesStore => ({
  extensions: EXTENSIONS.map((extension) => ({ ...extension })),
  rules: [ruleOfTeam('rule-search', LAB, SEARCH, 'off'), ruleOfTeam('rule-mail', STUDIO, MAIL, 'on')],
  choices: [choiceOfMine('choice-mail', MAIL, false)],
  administers: [LAB],
});

const HTTP_FORBIDDEN = 403;
export const NOT_ADMIN = 'Only a team admin can say which extensions the team uses';

const TeamOfBody = z.object({ team_extension: z.object({ team_id: z.string().optional() }) });

/** The team a rule's write is about: named in a new rule's body, or the stored rule's. */
async function teamOfWrite(request: Request, store: RulesStore, id: string | undefined): Promise<string | undefined> {
  if (id !== undefined) {
    return store.rules.find((rule) => rule.id === id)?.team_id;
  }
  return TeamOfBody.parse(await request.clone().json()).team_extension.team_id;
}

/** The mock server over `store`. */
export function rulesHandlers(store: RulesStore = rulesFixture()): RequestHandler[] {
  const refuseOutsiders = (method: 'post' | 'put' | 'delete', path: string): RequestHandler =>
    http[method](`*${path}`, async ({ request, params }) => {
      const id = typeof params['id'] === 'string' ? params['id'] : undefined;
      const team = await teamOfWrite(request, store, id);
      if (team !== undefined && !store.administers.includes(team)) {
        return HttpResponse.json({ detail: NOT_ADMIN }, { status: HTTP_FORBIDDEN });
      }
      return undefined;
    });
  return [
    http.get('*/v1/extension', () => HttpResponse.json({ extensions: store.extensions })),
    http.get('*/v1/user', () => HttpResponse.json({ user: { id: ME, email: 'ada@example.com' } })),
    http.get('*/v1/team', () =>
      HttpResponse.json({
        teams: [
          { id: LAB, name: 'Lab' },
          { id: STUDIO, name: 'Studio' },
        ],
      }),
    ),
    refuseOutsiders('post', TEAM_EXTENSION_ENDPOINT),
    refuseOutsiders('put', `${TEAM_EXTENSION_ENDPOINT}/:id`),
    refuseOutsiders('delete', `${TEAM_EXTENSION_ENDPOINT}/:id`),
    ...restTable({
      rows: () => store.rules,
      set: (rows) => (store.rules = rows),
      schema: TeamExtensionSchema,
      endpoint: TEAM_EXTENSION_ENDPOINT,
      single: 'team_extension',
      plural: 'team_extensions',
      filters: ['team_id', 'extension_id'],
      defaults: { rule: 'user' },
    }),
    ...restTable({
      rows: () => store.choices,
      set: (rows) => (store.choices = rows),
      schema: UserExtensionSchema,
      endpoint: USER_EXTENSION_ENDPOINT,
      single: 'user_extension',
      plural: 'user_extensions',
      filters: ['extension_id'],
      defaults: { enabled: true, user_id: ME },
    }),
  ];
}
