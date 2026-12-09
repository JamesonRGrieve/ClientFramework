// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { PageWithSlots } from '../../PageSlots';
import { Team } from './Team';
import { TeamFound } from './TeamFound';
import { TeamMembers } from './TeamMembers';
import { TeamPage } from './TeamPage';

/** The page for `params`, read as the element tree TeamPage returns (no data is fetched). */
const pageFor = async (params: { id?: string }): Promise<unknown> => TeamPage({ params: Promise.resolve(params) });

/** The tree for the team the page shows: Team in the sidebar, TeamMembers in the page, both given `team`. */
const showing = (team: Record<string, unknown>): object => ({
  props: {
    title: '',
    children: {
      type: PageWithSlots,
      props: {
        name: 'team',
        sidebarTitle: 'Team Details',
        sidebar: { type: Team, props: team },
        children: {
          type: TeamFound,
          props: {
            children: [
              { type: 'h1', props: { children: 'Team management' } },
              { props: { children: { type: TeamMembers, props: team } } },
            ],
          },
        },
      },
    },
  },
});

/** Where each part's team id would be: Team's in the sidebar, TeamFound's and TeamMembers' in the page. */
const SIDEBAR_TEAM = ['props', 'children', 'props', 'sidebar', 'props', 'teamId'];
const FOUND_TEAM = ['props', 'children', 'props', 'children', 'props', 'teamId'];
const MEMBERS_TEAM = [...FOUND_TEAM.slice(0, -1), 'children', '1', 'props', 'children', 'props', 'teamId'];

describe('TeamPage', () => {
  it("renders the 'team' page slots, with the team in the sidebar and, once found, its members in the page", async () => {
    const page = await pageFor({ id: 't1' });
    expect(page).toMatchObject(showing({ teamId: 't1' }));
    // The paths the next case reads do lead to the ids when there is one.
    expect(page).toHaveProperty(SIDEBAR_TEAM, 't1');
    expect(page).toHaveProperty(FOUND_TEAM, 't1');
    expect(page).toHaveProperty(MEMBERS_TEAM, 't1');
  });

  it('shows the active team, naming none and checking none, on the route without an id', async () => {
    const page = await pageFor({});
    expect(page).toMatchObject(showing({}));
    expect(page).not.toHaveProperty(SIDEBAR_TEAM);
    expect(page).toHaveProperty(FOUND_TEAM, undefined);
    expect(page).not.toHaveProperty(MEMBERS_TEAM);
  });
});
