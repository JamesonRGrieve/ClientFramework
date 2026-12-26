'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { DEFAULT_AUTH_PATH, MANAGE_PAGE, useWriteNotice, useZephyrexConfig, YOUR_TEAMS_ANCHOR } from 'zephyrex';
import type { InvitationAnswer } from './invitationsModel';
import { LINK_EXPIRED, type LinkOutcome, useInvitationLink } from './useInvitationLink';

/** What to tell the user once an answer is in; `tone` 'status' for what went as asked. */
function told(
  outcome: Exclude<LinkOutcome, { kind: 'member' }>,
  teamName: string,
): { text: string; tone: 'status' | 'alert' } {
  const team = teamName === '' ? 'this team' : teamName;
  switch (outcome.kind) {
    case 'joined': {
      const joined = outcome.team?.name ?? team;
      return { text: `You joined ${joined}${outcome.role === null ? '' : ` as ${outcome.role}`}.`, tone: 'status' };
    }
    case 'declined':
      return { text: 'Invitation declined.', tone: 'status' };
    case 'dismissed':
      return { text: `You did not join ${team}. The invitation stays open until it expires.`, tone: 'status' };
    case 'expired':
      return { text: LINK_EXPIRED, tone: 'alert' };
    case 'retry':
      return { text: outcome.problem, tone: 'alert' };
  }
}

/**
 * The invitation the user followed a link to, answered by the link's code. Shows nothing for someone who
 * came without one. Once accepted or declined it says how it went and the link is forgotten; a refusal
 * (expired, already a member, not this account's to decline) is said and the link stays.
 */
export function InvitationLink({ onSettled }: { onSettled: () => Promise<unknown> }): ReactElement {
  const { code, teamName, answer } = useInvitationLink(onSettled);
  const [pending, setPending] = useState(false);
  const { notice, say, clear } = useWriteNotice();
  const [memberOf, setMemberOf] = useState<string | null>(null);
  // The account page's Teams card, where a team the user is already in is listed.
  const yourTeams = `${useZephyrexConfig().config.auth?.authPath ?? DEFAULT_AUTH_PATH}${MANAGE_PAGE}#${YOUR_TEAMS_ANCHOR}`;
  const team = teamName === '' ? 'a team' : teamName;

  const respond = (action: InvitationAnswer): void => {
    setPending(true);
    void (async (): Promise<void> => {
      const outcome = await answer(action);
      if (outcome.kind === 'member') {
        clear();
        setMemberOf(teamName === '' ? 'this team' : teamName);
      } else {
        const { text, tone } = told(outcome, teamName);
        say(text, tone);
      }
      setPending(false);
    })();
  };

  const alreadyMember =
    memberOf === null ? null : (
      <p role='status' className='text-sm'>
        You’re already a member of {memberOf}.{' '}
        <a href={yourTeams} className='underline'>
          See your teams
        </a>
        .
      </p>
    );
  if (code === '') {
    // No link, or it is answered: only how the answer went, if there was one.
    return (
      <>
        <ProblemText {...notice} />
        {alreadyMember}
      </>
    );
  }
  return (
    <section aria-label='The invitation you followed' className='grid gap-2 rounded-md border p-4'>
      <p className='font-medium'>You were invited to join {team}.</p>
      <div className='flex gap-2'>
        <Button size='sm' disabled={pending} onClick={() => respond('accept')}>
          Accept
        </Button>
        <Button size='sm' variant='outline' disabled={pending} onClick={() => respond('decline')}>
          Decline
        </Button>
      </div>
      <ProblemText {...notice} />
      {alreadyMember}
    </section>
  );
}
