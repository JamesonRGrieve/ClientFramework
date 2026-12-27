'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import Link from 'next/link.js';
import type { ReactNode } from 'react';
import { LoadProblem } from '../../../../components/ui/load-problem';
import { DEFAULT_AUTH_PATH, MANAGE_PAGE, YOUR_TEAMS_ANCHOR } from '../../authPath';
import { useTeam } from '../../hooks';
import { useZephyrexConfig } from '../../ZephyrexProvider';
import { useTeamMembers } from './useTeamManagement';

/** The page's one h1 while it has no team to show yet. */
function Heading({ children = 'Team management' }: { children?: string }): ReactNode {
  return <h1 className='px-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl'>{children}</h1>;
}

/** A team the caller can't see: the server's 404 says the same whether it was removed or never theirs. */
function TeamNotFound(): ReactNode {
  const { config } = useZephyrexConfig();
  const yourTeams = `${config.auth?.authPath ?? DEFAULT_AUTH_PATH}${MANAGE_PAGE}#${YOUR_TEAMS_ANCHOR}`;
  return (
    <>
      <Heading>Team not found</Heading>
      <div className='grid gap-3 px-4'>
        <p className='text-muted-foreground'>It may have been removed, or you&rsquo;re not a member.</p>
        <p>
          <Link
            href={yourTeams}
            className='font-medium underline underline-offset-4 hover:text-primary-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            Back to your teams
          </Link>
        </p>
      </div>
    </>
  );
}

export interface TeamFoundProps {
  /** The route's team; undefined for the active team, which needs no check. */
  teamId: string | undefined;
  /** The page for the team, shown once the server has it. */
  children: ReactNode;
}

/**
 * The team page for a named team, once the server has it. The server answers 404 for a team the caller
 * can't see, which useTeam reads as null, a settled answer that never retries: the page then says
 * Team not found, with a way back to your teams. Any other failure is a LoadProblem; until the answer
 * comes, the page says it is loading.
 */
export function TeamFound({ teamId, children }: TeamFoundProps): ReactNode {
  const { data: team, error, mutate } = useTeam(teamId);
  // Ask for the members beside the team, not after it: TeamMembers reads the same key once it mounts.
  useTeamMembers(teamId);
  if (teamId === undefined || (team !== undefined && team !== null)) {
    return children;
  }
  if (error !== undefined) {
    return (
      <>
        <Heading />
        <LoadProblem what='this team' error={error} onRetry={mutate} className='mx-4 w-auto' />
      </>
    );
  }
  if (team === null) {
    return <TeamNotFound />;
  }
  return (
    <>
      <Heading />
      <p role='status' className='px-4 text-sm text-muted-foreground'>
        Loading the team…
      </p>
    </>
  );
}
