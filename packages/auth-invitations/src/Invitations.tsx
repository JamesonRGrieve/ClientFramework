'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { GuardedConflict, writeProblem } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { InvitationLink } from './InvitationLink';
import type { InvitationAnswer, PendingInvitation } from './invitationsModel';
import { useUserInvitations } from './useUserInvitations';

const ANSWER_FAILURE = 'The invitation could not be answered.';

const formatExpiry = (expiresAt: string | null | undefined): string =>
  expiresAt === null || expiresAt === undefined ? 'Does not expire' : `Expires ${new Date(expiresAt).toLocaleString()}`;

function InvitationRow({
  invitation,
  onAnswer,
}: {
  invitation: PendingInvitation;
  onAnswer: (invitation: PendingInvitation, action: InvitationAnswer) => Promise<string | null>;
}): ReactElement {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const team = invitation.team?.name ?? 'A team';

  const answer = (action: InvitationAnswer): void => {
    setPending(true);
    void (async (): Promise<void> => {
      setProblem(await onAnswer(invitation, action));
      setPending(false);
    })();
  };

  return (
    <li className='grid gap-2 p-4'>
      <div>
        <p className='font-medium'>
          {team}
          {invitation.role !== null && invitation.role !== undefined && (
            <span className='font-normal text-muted-foreground'> as {invitation.role.name}</span>
          )}
        </p>
        <p className='text-sm text-muted-foreground'>{formatExpiry(invitation.expires_at)}</p>
      </div>
      <div className='flex gap-2'>
        <Button
          size='sm'
          disabled={pending}
          aria-label={`Accept the invitation to ${team}`}
          onClick={() => answer('accept')}
        >
          Accept
        </Button>
        <Button
          size='sm'
          variant='outline'
          disabled={pending}
          aria-label={`Decline the invitation to ${team}`}
          onClick={() => answer('decline')}
        >
          Decline
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** Team invitations awaiting the signed-in user's answer. */
export function PendingInvitations(): ReactElement {
  const { invitations, answer } = useUserInvitations();
  const [problem, setProblem] = useState<string | null>(null);

  // An answer refused because the invitation changed first shows its conflict above the list.
  const onAnswer = async (invitation: PendingInvitation, action: InvitationAnswer): Promise<string | null> =>
    writeProblem(answer.save(invitation, { answer: action }), ANSWER_FAILURE);
  const conflictAnswer = answer.conflict?.mine.answer;

  const items = invitations.data ?? [];
  // Read once and typed: SWRResponse's Config parameter defaults to any, so each read of invitations counts as untyped.
  const refresh: () => Promise<unknown> = invitations.mutate;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Invitations</CardTitle>
        <CardDescription>Teams that have invited you to join.</CardDescription>
      </CardHeader>
      <CardContent>
        <InvitationLink onSettled={refresh} />
        {invitations.error !== undefined && (
          <LoadProblem what='your invitations' error={invitations.error} onRetry={refresh} />
        )}
        <GuardedConflict
          action={answer}
          applyLabel={conflictAnswer === 'decline' ? 'Decline anyway' : 'Accept anyway'}
          onResolve={(writing) => {
            void writeProblem(writing, ANSWER_FAILURE).then(setProblem);
          }}
        />
        <ProblemText>{problem}</ProblemText>
        {invitations.error === undefined && items.length === 0 && (
          <ListStatus loading={invitations.isLoading}>You have no pending invitations.</ListStatus>
        )}
        {items.length > 0 && (
          <ul aria-label='Pending invitations' className='divide-y rounded-md border'>
            {items.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} onAnswer={onAnswer} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
