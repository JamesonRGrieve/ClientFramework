// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamSectionProps } from '../../types';
import { TeamMembers } from './TeamMembers';
import { withSession } from '@/testing/session';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

let signOut: () => void = () => undefined;
beforeEach(() => {
  signOut = withSession();
});
afterEach(() => {
  signOut();
});

const SERVER = testConfig.server.baseUrl;
const TEAM = '11111111-1111-1111-1111-111111111111';
const ME = '22222222-2222-2222-2222-222222222222';
const THEM = '33333333-3333-3333-3333-333333333333';
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;

const ROLES = [
  { id: 'r-user', name: 'user', friendly_name: 'User', parent_id: null, team_id: null },
  { id: 'r-admin', name: 'admin', friendly_name: 'Admin', parent_id: 'r-user', team_id: null },
  { id: 'r-super', name: 'superadmin', friendly_name: 'Superadmin', parent_id: 'r-admin', team_id: null },
];

const json = (body: object): Response =>
  new Response(JSON.stringify(body), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } });

const member = (id: string, userId: string, roleId: string, email: string): object => ({
  id,
  user_id: userId,
  team_id: TEAM,
  role_id: roleId,
  user: { id: userId, email },
  role: ROLES.find((role) => role.id === roleId),
  created_at: '2026-09-29T11:00:00.000001',
});

const HTTP_CONFLICT = 409;
const LAST_ADMIN = 'A team must keep at least one admin';

interface Server {
  myRole: string;
  /** Whether THEM has been removed from the team. */
  themRemoved: boolean;
  /** Whether someone else changed THEM's role after the page loaded. */
  theirRoleChanged: boolean;
  /** Whether the members read fails with a 500. */
  membersDown: boolean;
  calls: { url: string; init: RequestInit | undefined }[];
}

const MY_EMAIL = 'me@example.com';
const THEIR_EMAIL = 'them@example.com';
const HTTP_SERVER_ERROR = 500;

const HTTP_PRECONDITION_FAILED = 412;
const MAKE_ADMIN = '{"user_team":{"role_id":"r-admin"}}';
const CHANGED = '2026-09-29T11:30:00.000002';
const theirChangedMembership = { ...member('m2', THEM, 'r-super', THEIR_EMAIL), updated_at: CHANGED };

/** The server's answer to a write; an unexpected one fails loudly. */
function written(server: Server, url: string, method: string, init: RequestInit | undefined): Response {
  const members = `${SERVER}/v1/team/${TEAM}/user`;
  if (url.startsWith(members) && method === 'PATCH') {
    // Someone made them a superadmin first: only a change made against that version goes through.
    if (server.theirRoleChanged && new Headers(init?.headers).get('If-Match') !== `"${CHANGED}"`) {
      return new Response(
        JSON.stringify({ detail: 'The record was changed since it was read', current: theirChangedMembership }),
        { status: HTTP_PRECONDITION_FAILED },
      );
    }
    return json({ message: 'Role updated successfully' });
  }
  if (url === `${members}/${THEM}` && method === 'DELETE') {
    server.themRemoved = true;
    return new Response(null, { status: HTTP_NO_CONTENT });
  }
  if (url === `${members}/${ME}` && method === 'DELETE') {
    return new Response(JSON.stringify({ detail: LAST_ADMIN }), { status: HTTP_CONFLICT });
  }
  return new Response('{"detail":"unexpected"}', { status: HTTP_SERVER_ERROR });
}

/** The server's answer to a read; the app shell's own reads get nothing. */
function read(server: Server, url: string): Response {
  if (url === `${SERVER}/v1/user`) {
    return json({ user: { id: ME, email: MY_EMAIL } });
  }
  if (url === `${SERVER}/v1/team`) {
    return json({ teams: [{ id: TEAM, name: 'Alpha', description: null }] });
  }
  if (url === `${SERVER}/v1/team/${TEAM}/user`) {
    if (server.membersDown) {
      return new Response('{"detail":"The database is restarting"}', { status: HTTP_SERVER_ERROR });
    }
    return json({
      user_teams: [
        member('m1', ME, server.myRole, MY_EMAIL),
        ...(server.themRemoved ? [] : [member('m2', THEM, 'r-user', THEIR_EMAIL)]),
      ],
    });
  }
  if (url.startsWith(`${SERVER}/v1/role`)) {
    return json({ roles: ROLES, pagination: { has_more: false } });
  }
  if (url === `${SERVER}/v1/extension`) {
    // A server running no extensions: a server extension's team sections go once this is read.
    return json({ extensions: [] });
  }
  return json({});
}

const serve = (server: Server): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string, init?: RequestInit) => {
      const url = String(input);
      server.calls.push({ url, init });
      const method = init?.method ?? 'GET';
      return Promise.resolve(method === 'GET' ? read(server, url) : written(server, url, method, init));
    }),
  );
};

const renderMembers = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <TeamMembers teamId={TEAM} />
    </TestWrapper>,
  );

describe('TeamMembers', () => {
  let server: Server;

  beforeEach(() => {
    server = {
      myRole: 'r-admin',
      themRemoved: false,
      theirRoleChanged: false,
      membersDown: false,
      calls: [],
    };
    serve(server);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lets an admin change another member’s role, up to their own', async () => {
    const user = userEvent.setup();
    const view = renderMembers();
    const role = await view.findByLabelText('Role for them@example.com');
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['User', 'Admin']);
    expect(view.queryByLabelText('Role for me@example.com')).toBeNull();
    await user.selectOptions(role, 'r-admin');
    await vi.waitFor(() => {
      expect(server.calls.some(({ init }) => init?.method === 'PATCH')).toBe(true);
    });
    const patch = server.calls.find(({ init }) => init?.method === 'PATCH');
    expect(patch?.url).toBe(`${SERVER}/v1/team/${TEAM}/user/${THEM}`);
    expect(patch?.init?.body).toBe(MAKE_ADMIN);
  });

  it('shows a role change made after someone else changed the role, by role name, and saves the choice over it', async () => {
    server.theirRoleChanged = true;
    const user = userEvent.setup();
    const view = renderMembers();
    await user.selectOptions(await view.findByLabelText('Role for them@example.com'), 'r-admin');
    expect(await view.findByRole('radio', { name: 'Yours: Admin' })).toBeChecked();
    expect(view.getByRole('radio', { name: 'Current: Superadmin' })).not.toBeChecked();
    await user.click(view.getByRole('button', { name: 'Save merged' }));
    await vi.waitFor(() => {
      expect(view.queryByRole('button', { name: 'Save merged' })).toBeNull();
    });
    const patches = server.calls.filter(({ init }) => init?.method === 'PATCH');
    expect(patches.map(({ init }) => [init?.body, new Headers(init?.headers).get('If-Match')])).toEqual([
      [MAKE_ADMIN, '"2026-09-29T11:00:00.000001"'],
      [MAKE_ADMIN, `"${CHANGED}"`],
    ]);
  });

  it('lets an admin remove a member after confirming', async () => {
    const user = userEvent.setup();
    const view = renderMembers();
    await user.click(await view.findByRole('button', { name: 'Remove them@example.com from the team' }));
    expect(server.calls.some(({ init }) => init?.method === 'DELETE')).toBe(false);
    await user.click(view.getByRole('button', { name: 'Yes, remove them@example.com' }));
    await vi.waitFor(() => {
      expect(view.queryByText(THEIR_EMAIL)).toBeNull();
    });
    expect(server.calls.find(({ init }) => init?.method === 'DELETE')?.url).toBe(`${SERVER}/v1/team/${TEAM}/user/${THEM}`);
  });

  it('keeps the team’s last admin, saying why, when they try to leave', async () => {
    const user = userEvent.setup();
    const view = renderMembers();
    await user.click(await view.findByRole('button', { name: 'Leave the team' }));
    await user.click(view.getByRole('button', { name: 'Yes, leave' }));
    expect(await view.findByRole('alert')).toHaveTextContent(LAST_ADMIN);
    expect(view.getByText('me@example.com')).toBeInTheDocument();
  });

  it('says the members could not be loaded, with the reason, and loads them again on asking', async () => {
    server.membersDown = true;
    const view = renderMembers();
    expect(await view.findByRole('alert')).toHaveTextContent(
      "The team's members could not be loaded.The database is restarting",
    );
    server.membersDown = false;
    await userEvent.click(view.getByRole('button', { name: 'Try again' }));
    const list = await view.findByRole('list', { name: 'Team members' });
    expect(await within(list).findByText(THEIR_EMAIL)).toBeInTheDocument();
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('offers a member who is not an admin only leaving', async () => {
    server.myRole = 'r-user';
    const view = renderMembers();
    expect(await view.findByRole('button', { name: 'Leave the team' })).toBeInTheDocument();
    expect(view.queryByRole('button', { name: /^Remove / })).toBeNull();
  });

  it('shows a member who is not an admin the members without controls', async () => {
    server.myRole = 'r-user';
    const view = renderMembers();
    const list = await view.findByRole('list', { name: 'Team members' });
    expect(await within(list).findByText(THEIR_EMAIL)).toBeInTheDocument();
    expect(await within(list).findAllByText('User')).toHaveLength(2);
    expect(view.queryByRole('combobox')).toBeNull();
  });

  it('renders each active extension’s team sections, told about the team and the viewer', async () => {
    const Section = ({ teamId, teamName, admin, roles, assignable }: TeamSectionProps): ReactElement => (
      <p>
        {`${teamId} ${teamName} ${String(admin)} ${String(roles.length)} ${assignable.map((role) => role.id).join(',')}`}
      </p>
    );
    const view = render(
      <TestWrapper config={{ extensions: [{ name: 'probe', teamSections: [Section, Section] }] }}>
        <TeamMembers teamId={TEAM} />
      </TestWrapper>,
    );
    expect(await view.findAllByText(`${TEAM} Alpha true 3 r-user,r-admin`)).toHaveLength(2);
  });

  it('leaves out the team sections of an extension the server does not run', async () => {
    const Section = (): ReactElement => <p>From the server extension</p>;
    const view = render(
      <TestWrapper config={{ extensions: [{ name: 'absent', serverExtension: 'absent', teamSections: [Section] }] }}>
        <TeamMembers teamId={TEAM} />
      </TestWrapper>,
    );
    expect(await view.findByText(THEIR_EMAIL)).toBeInTheDocument();
    // Shown until the server's list is read, as every registered extension is; gone once it says so.
    await waitFor(() => {
      expect(view.queryByText('From the server extension')).toBeNull();
    });
  });
});
