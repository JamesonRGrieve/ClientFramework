// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { PageWithSlots } from '../../PageSlots';
import { Team } from './Team';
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
        children: [
          { type: 'h1', props: { children: 'Team management' } },
          { props: { children: { type: TeamMembers, props: team } } },
        ],
      },
    },
  },
});

/** Matches any team id at all (held as unknown, so the tree stays typed). */
const ANY_ID: unknown = expect.anything();

/** Either part given any team id at all. */
const naming = (where: 'sidebar' | 'members'): object =>
  where === 'sidebar'
    ? { props: { children: { props: { sidebar: { props: { teamId: ANY_ID } } } } } }
    : {
        props: {
          children: { props: { children: [{}, { props: { children: { props: { teamId: ANY_ID } } } }] } },
        },
      };

describe('TeamPage', () => {
  it("renders the 'team' page slots, with the team in the sidebar and its members in the page", async () => {
    expect(await pageFor({ id: 't1' })).toMatchObject(showing({ teamId: 't1' }));
  });

  it('shows the active team, naming none, on the route without an id', async () => {
    const page = await pageFor({});
    expect(page).toMatchObject(showing({}));
    expect(page).not.toMatchObject(naming('sidebar'));
    expect(page).not.toMatchObject(naming('members'));
  });
});
