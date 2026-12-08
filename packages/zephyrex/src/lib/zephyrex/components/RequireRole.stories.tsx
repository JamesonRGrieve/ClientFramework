// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, type HttpHandler, HttpResponse } from 'msw';
import type { ComponentType, ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from '../../../testing/storyRoot';
import { setActiveTeam } from '../cookies';
import { ADMIN_ROLE_ID, SUPERADMIN_ROLE_ID } from '../hooks';
import { RequireRole } from './RequireRole';

const ME = 'u-me';
const TEAM = 't-rota';
const MEMBER_ROLE_ID = 'r-member';
const ADMIN_TOOLS = 'Delete the team';
const NOT_ALLOWED = 'Only an admin can delete the team.';

/** Ada, on the active team with `roleId`. */
const on = (roleId: string): HttpHandler[] => [
  http.get('*/v1/user', () => HttpResponse.json({ user: { id: ME, email: 'ada@example.com' } })),
  http.get(`*/v1/team/${TEAM}/user`, () =>
    HttpResponse.json({ user_teams: [{ id: 'm1', user_id: ME, team_id: TEAM, role_id: roleId }] }),
  ),
];

/** The team the story's role is on, made the active one, as choosing it in the app does. */
const withActiveTeam = (Story: ComponentType): ReactElement => {
  setActiveTeam(TEAM);
  return <Story />;
};

const shows =
  (text: string) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(await within(canvasElement).findByText(text)).toBeInTheDocument();
  };

const meta: Meta<typeof RequireRole> = {
  title: 'zephyrex/RequireRole',
  component: RequireRole,
  parameters: { layout: 'padded' },
  decorators: [withActiveTeam, withZephyrexApi, withSignedIn],
  args: {
    role: 'admin',
    children: <button type='button'>{ADMIN_TOOLS}</button>,
    fallback: <p>{NOT_ALLOWED}</p>,
  },
};
export default meta;

type Story = StoryObj<typeof RequireRole>;

/** An admin of the active team sees what the role guards. */
export const Admin: Story = {
  parameters: { msw: { handlers: on(ADMIN_ROLE_ID) } },
  play: shows(ADMIN_TOOLS),
};

/** A superadmin counts as an admin too. */
export const SuperadminAsAdmin: Story = {
  parameters: { msw: { handlers: on(SUPERADMIN_ROLE_ID) } },
  play: shows(ADMIN_TOOLS),
};

/** A plain member sees the fallback instead. */
export const Member: Story = {
  parameters: { msw: { handlers: on(MEMBER_ROLE_ID) } },
  play: shows(NOT_ALLOWED),
};

/** Superadmin only: an admin sees the fallback. */
export const SuperadminOnly: Story = {
  args: { role: 'superadmin', children: <button type='button'>Edit every team’s roles</button> },
  parameters: { msw: { handlers: on(ADMIN_ROLE_ID) } },
  play: shows(NOT_ALLOWED),
};

/** While the team's members load, the role is unknown: the fallback, never a flash of the guarded part. */
export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get('*/v1/user', () => HttpResponse.json({ user: { id: ME, email: 'ada@example.com' } })),
        http.get(`*/v1/team/${TEAM}/user`, async () => {
          await delay('infinite');
          return HttpResponse.json({});
        }),
      ],
    },
  },
  play: shows(NOT_ALLOWED),
};
