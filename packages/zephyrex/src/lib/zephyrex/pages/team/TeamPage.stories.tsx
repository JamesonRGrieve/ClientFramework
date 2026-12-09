// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, type HttpHandler, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { ServerPage, withSignedIn, withZephyrexApi } from '../../../../testing/storyRoot';
import { TeamPage } from './TeamPage';
import { SidebarContentProvider, useSidebarContent } from '@/components/appwrapper/src/SidebarContentManager';
import { SidebarProvider } from '@/components/ui/sidebar';

const ME = 'u-me';
const TEAM = 't-alpha';
/** Ada's team, as the server answers it. */
const ALPHA = { id: TEAM, name: 'Analytical Engines', description: 'Babbage’s machines' };
/** The heading for a team the viewer can't see, and the server's detail for it. */
const NOT_FOUND = 'Team not found';
/** A role as GET /v1/role returns it: a parent role or none, global or a team's own. */
interface Role {
  id: string;
  name: string;
  parent_id: string | null;
  team_id: string | null;
}

const ADMIN_ROLE: Role = { id: 'r-admin', name: 'admin', parent_id: 'r-user', team_id: null };
const USER_ROLE: Role = { id: 'r-user', name: 'user', parent_id: null, team_id: null };

const member = (id: string, email: string, role: Role) => ({
  id: `m-${id}`,
  user_id: id,
  team_id: TEAM,
  role_id: role.id,
  user: { id, email },
  role,
});

/** Ada's team, with `members` on it. */
const team = (members: ReturnType<typeof member>[]): HttpHandler[] => [
  http.get('*/v1/user', () => HttpResponse.json({ user: { id: ME, email: 'ada@example.com' } })),
  http.get('*/v1/team', () => HttpResponse.json({ teams: [ALPHA] })),
  http.get(`*/v1/team/${TEAM}/user`, () => HttpResponse.json({ user_teams: members })),
  http.get('*/v1/role', () => HttpResponse.json({ roles: [USER_ROLE, ADMIN_ROLE], pagination: { has_more: false } })),
  http.get(`*/v1/team/${TEAM}`, () => HttpResponse.json({ team: ALPHA })),
];

/** The route's team as the server answers it for someone who can't see it: 404, members too. */
const notFound = (): Response => HttpResponse.json({ detail: NOT_FOUND }, { status: 404 });
const unseen: HttpHandler[] = [http.get(`*/v1/team/${TEAM}`, notFound), http.get(`*/v1/team/${TEAM}/user`, notFound)];

/** The context sidebar the shell shows beside the page: TeamPage puts the team switcher there. */
function ContextSidebar(): ReactElement {
  const { title, content } = useSidebarContent();
  return (
    <aside aria-label={title ?? undefined} className='w-72 shrink-0 border-l p-3'>
      {content}
    </aside>
  );
}

/** /team/[id] as Next renders it: the async server page, given its route id. */
function TeamRoute({ id }: { id: string }): ReactElement {
  return (
    <SidebarContentProvider>
      <div className='flex'>
        <div className='min-w-0 flex-1'>
          <ServerPage page={async () => TeamPage({ params: Promise.resolve({ id }) })} />
        </div>
        <ContextSidebar />
      </div>
    </SidebarContentProvider>
  );
}

const meta: Meta<typeof TeamRoute> = {
  title: 'zephyrex/Team/TeamPage',
  component: TeamRoute,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <SidebarProvider>
        <Story />
      </SidebarProvider>
    ),
    withSignedIn,
    withZephyrexApi,
  ],
  args: { id: TEAM },
};
export default meta;

type Story = StoryObj<typeof TeamRoute>;

/** An admin's team with two members, the switcher in the sidebar. */
export const Filled: Story = {
  parameters: {
    msw: { handlers: team([member(ME, 'ada@example.com', ADMIN_ROLE), member('u-cb', 'charles@example.com', USER_ROLE)]) },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Team management' })).toBeInTheDocument();
    await expect(await canvas.findByText('charles@example.com')).toBeInTheDocument();
    await expect(await canvas.findByRole('complementary', { name: 'Team Details' })).toBeInTheDocument();
  },
};

/** The members still loading. */
export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        ...team([]).filter((_, index) => index !== 2),
        http.get(`*/v1/team/${TEAM}/user`, async () => {
          await delay('infinite');
          return HttpResponse.json({ user_teams: [] });
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Team management' })).toBeInTheDocument();
    // The heading shows while the team itself loads too ("Loading the team…"): wait for the members' own.
    await expect(await canvas.findByText('Loading…')).toBeInTheDocument();
  },
};

/** The members could not be read. */
export const MembersError: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*/v1/team/${TEAM}/user`, () => HttpResponse.json({ detail: 'Database unavailable' }, { status: 500 })),
        ...team([]),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("The team's members could not be loaded.")).toBeInTheDocument();
  },
};

/** A team with nobody on it yet. */
export const Empty: Story = {
  parameters: { msw: { handlers: team([]) } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('This team has no members.')).toBeInTheDocument();
  },
};

/** A team the viewer can't see, removed or never theirs: the server answers 404, and nothing retries. */
export const NotFound: Story = {
  parameters: { msw: { handlers: [...unseen, ...team([])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: NOT_FOUND })).toBeInTheDocument();
    await expect(canvas.getByText('It may have been removed, or you’re not a member.')).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: 'Back to your teams' })).toHaveAttribute(
      'href',
      '/user/manage#your-teams',
    );
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};

/** The team itself could not be read: a problem to retry, not Team not found. */
export const TeamError: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*/v1/team/${TEAM}`, () => HttpResponse.json({ detail: 'Database unavailable' }, { status: 500 })),
        ...team([]),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('This team could not be loaded.')).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: NOT_FOUND })).toBeNull();
  },
};
