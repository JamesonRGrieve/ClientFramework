// SPDX-License-Identifier: AGPL-3.0-or-later
// The denials' mock server, shared by the tests and the stories. It compiles with the package, as
// src/testing does, but no export map entry names it.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { z } from 'zod';
import { ACCESS_DENIAL_ENDPOINT, ACL_EXTENSION, type Denial } from './denialsApi';
import { notFound, refuseStale, serverExtensions, versionStamp } from '@/testing/msw';

/** The signed-in user, who may share the mock agent. */
export const ME = 'user-ada';
/** A teammate of theirs, and the team they share, with its own role besides the system ones. */
export const TEAMMATE = 'user-grace';
export const TEAM = 'team-lab';
export const INTERN_ROLE = 'role-intern';
/** The record the stories and tests keep people from. */
export const RECORD = { type: 'agents', id: 'agent-scribe' } as const;

const HTTP_FORBIDDEN = 403;
const HTTP_UNPROCESSABLE = 422;
const optionalText = z.string().nullable().optional();
const DenyBodySchema = z.object({
  resource_type: z.string(),
  resource_id: z.string(),
  user_id: optionalText,
  team_id: optionalText,
  role_id: optionalText,
  deny_view: z.boolean().default(false),
  deny_execute: z.boolean().default(false),
  deny_copy: z.boolean().default(false),
  deny_edit: z.boolean().default(false),
  deny_delete: z.boolean().default(false),
  deny_share: z.boolean().default(false),
  expires_at: optionalText,
});

const ROLES = [
  { id: 'role-user', name: 'user', friendly_name: 'User', parent_id: null, team_id: null },
  { id: 'role-admin', name: 'admin', friendly_name: 'Admin', parent_id: 'role-user', team_id: null },
  { id: INTERN_ROLE, name: 'intern', friendly_name: 'Intern', parent_id: 'role-user', team_id: TEAM },
  { id: 'role-elsewhere', name: 'guest', friendly_name: 'Guest', parent_id: 'role-user', team_id: 'team-other' },
];

const membership = (userId: string, email: string, displayName: string): object => ({
  id: `membership-${userId}`,
  user_id: userId,
  team_id: TEAM,
  role_id: 'role-user',
  user: { id: userId, email, display_name: displayName },
  role: ROLES[0],
});

/** The signed-in user, their one team, its members and the roles they can see. */
export const peopleHandlers = (): RequestHandler[] => [
  http.get('*/v1/user', () => HttpResponse.json({ user: { id: ME, email: 'ada@example.com' } })),
  http.get('*/v1/team', () => HttpResponse.json({ teams: [{ id: TEAM, name: 'Lab' }] })),
  http.get(`*/v1/team/${TEAM}/user`, () =>
    HttpResponse.json({
      user_teams: [membership(ME, 'ada@example.com', 'Ada'), membership(TEAMMATE, 'grace@example.com', 'Grace')],
    }),
  ),
  http.get('*/v1/role', () => HttpResponse.json({ roles: ROLES })),
];

/** A denial already standing, as the server lists it. */
export const denialOf = (id: string, fields: Partial<Denial>): Denial => ({
  id,
  resource_type: RECORD.type,
  resource_id: RECORD.id,
  deny_view: false,
  deny_execute: false,
  deny_copy: false,
  deny_edit: false,
  deny_delete: false,
  deny_share: false,
  created_at: '2026-12-30T09:00:00.000001',
  updated_at: '2026-12-30T09:00:00.000001',
  ...fields,
});

/** What the mock server refuses as the real one does: who can't be named, and what must be said. */
function refusal(body: z.infer<typeof DenyBodySchema>): string | null {
  if (Boolean(body.user_id) === Boolean(body.team_id)) {
    return 'Name a user or a team, one of the two';
  }
  if (body.user_id === ME) {
    return 'You cannot shut yourself out';
  }
  const levels = [body.deny_view, body.deny_execute, body.deny_copy, body.deny_edit, body.deny_delete, body.deny_share];
  return levels.some(Boolean) ? null : 'Say what is denied: at least one deny_ field';
}

/**
 * The server running acl_rbac over `denials`: the list of one record's, a new one (refused as the
 * server refuses it), and a removal held to the denial's version. With `mayShare` false, the
 * viewer may not share the record, and every call answers 403 as the server's does.
 */
export function denialHandlers(denials: Denial[], { mayShare = true }: { mayShare?: boolean } = {}): RequestHandler[] {
  let made = 0;
  const forbidden = (): Response =>
    HttpResponse.json({ detail: 'Only someone who may share this record says who is kept out' }, { status: HTTP_FORBIDDEN });
  return [
    serverExtensions(ACL_EXTENSION),
    ...peopleHandlers(),
    http.get(`*${ACCESS_DENIAL_ENDPOINT}/:type/:id`, ({ params: { type, id } }) =>
      mayShare
        ? HttpResponse.json({
            denials: denials.filter((row) => row.resource_type === type && row.resource_id === id),
          })
        : forbidden(),
    ),
    http.post(`*${ACCESS_DENIAL_ENDPOINT}`, async ({ request }) => {
      if (!mayShare) {
        return forbidden();
      }
      const body = DenyBodySchema.parse(await request.json());
      const refused = refusal(body);
      if (refused !== null) {
        return HttpResponse.json({ detail: refused }, { status: HTTP_UNPROCESSABLE });
      }
      made += 1;
      const stamp = versionStamp();
      const row = denialOf(`denial-${String(made)}`, {
        ...body,
        denied_by_user_id: ME,
        created_at: stamp,
        updated_at: stamp,
      });
      denials.push(row);
      return HttpResponse.json(row);
    }),
    http.delete(`*${ACCESS_DENIAL_ENDPOINT}/:id`, ({ params: { id }, request }) => {
      const at = denials.findIndex((row) => row.id === id);
      const found = denials.at(at);
      if (at < 0 || found === undefined) {
        return notFound();
      }
      const stale = refuseStale(request, found);
      if (stale !== null) {
        return stale;
      }
      denials.splice(at, 1);
      return HttpResponse.json({ id });
    }),
  ];
}
