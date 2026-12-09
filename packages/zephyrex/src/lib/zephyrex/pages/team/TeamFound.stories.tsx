// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, HttpResponse } from 'msw';
import { expect, within } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from '../../../../testing/storyRoot';
import { TeamFound } from './TeamFound';

const TEAM = 't-alpha';
const PAGE = 'The page for Analytical Engines';

const members = http.get(`*/v1/team/${TEAM}/user`, () => HttpResponse.json({ user_teams: [] }));

const meta: Meta<typeof TeamFound> = {
  title: 'zephyrex/Team/TeamFound',
  component: TeamFound,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { teamId: TEAM, children: <p>{PAGE}</p> },
};
export default meta;

type Story = StoryObj<typeof TeamFound>;

/** The server has the team: the page shows. */
export const Found: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*/v1/team/${TEAM}`, () =>
          HttpResponse.json({ team: { id: TEAM, name: 'Analytical Engines', description: null } }),
        ),
        members,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(PAGE)).toBeInTheDocument();
  },
};

/** The active team, with no route id: the page shows at once, with nothing to check. */
export const ActiveTeam: Story = {
  args: { teamId: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(PAGE)).toBeInTheDocument();
  },
};

/** The answer hasn't come yet. */
export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*/v1/team/${TEAM}`, async () => {
          await delay('infinite');
          return HttpResponse.json({});
        }),
        members,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('status')).toHaveTextContent('Loading the team…');
  },
};

/** The server answers 404: removed, or never the viewer's. */
export const NotFound: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*/v1/team/${TEAM}`, () => HttpResponse.json({ detail: 'Team not found' }, { status: 404 })),
        members,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Team not found' })).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: 'Back to your teams' })).toBeInTheDocument();
  },
};

/** Any other failure: a problem loading the team, to retry. */
export const Problem: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*/v1/team/${TEAM}`, () => HttpResponse.json({ detail: 'Database unavailable' }, { status: 500 })),
        members,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('This team could not be loaded.')).toBeInTheDocument();
  },
};
