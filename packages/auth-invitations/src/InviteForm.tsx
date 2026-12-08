'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { useWriteNotice } from 'zephyrex';
import { type Role, roleLabel } from 'zephyrex/pages/team';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { MAX_INVITE_EMAILS, parseInviteEmails } from './teamInvitationsModel';
import { type InviteOutcome, useInvitationActions } from './useTeamInvitations';

export type InviteFormProps = {
  teamId: string;
  /** The roles the viewer may invite with, lowest first; the first is preselected. */
  roles: Role[];
  onInvited: () => Promise<void>;
};

/** Who an invite reached, and who the server skipped because they were already invited. */
function inviteSummary({ sent, skipped }: InviteOutcome): string {
  if (skipped === null) {
    return 'Invitations sent. Anyone already invited with this role was skipped.';
  }
  const already = skipped.length === 0 ? '' : ` Already invited, so not sent again: ${skipped.join(', ')}.`;
  return `Invited ${sent.join(', ')}.${already}`;
}

/** Invite people into a team by email; the server emails each address its link. */
export function InviteForm({ teamId, roles, onInvited }: InviteFormProps): ReactElement {
  const emailsId = useId();
  const roleId = useId();
  const { invite } = useInvitationActions();
  const [emails, setEmails] = useState('');
  const [chosenRole, setChosenRole] = useState('');
  const [pending, setPending] = useState(false);
  const { notice, say } = useWriteNotice();
  const role = roles.some(({ id }) => id === chosenRole) ? chosenRole : (roles[0]?.id ?? '');

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const parsed = parseInviteEmails(emails);
    if ('problem' in parsed) {
      say(parsed.problem);
      return;
    }
    setPending(true);
    void (async (): Promise<void> => {
      try {
        const outcome = await invite(teamId, role, parsed.emails);
        setEmails('');
        say(inviteSummary(outcome), 'status');
        await onInvited();
      } catch (error) {
        say(error instanceof Error ? error.message : 'The invitation could not be sent.');
      } finally {
        setPending(false);
      }
    })();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite people</CardTitle>
        <CardDescription>
          Up to {MAX_INVITE_EMAILS} addresses, separated by commas. Each gets an email with a link to join.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className='grid gap-4' onSubmit={submit}>
          <div className='grid gap-2'>
            <Label htmlFor={emailsId}>Email addresses</Label>
            <textarea
              id={emailsId}
              className='min-h-16 rounded-md border bg-background px-3 py-2 text-sm'
              value={emails}
              onChange={(event) => setEmails(event.target.value)}
              placeholder='ada@example.com, grace@example.com'
            />
          </div>
          <div className='grid gap-2'>
            <Label htmlFor={roleId}>Role</Label>
            <select
              id={roleId}
              className='rounded-md border bg-background px-3 py-2 text-sm'
              value={role}
              onChange={(event) => setChosenRole(event.target.value)}
            >
              {roles.map((option) => (
                <option key={option.id} value={option.id}>
                  {roleLabel(option)}
                </option>
              ))}
            </select>
          </div>
          <Button type='submit' disabled={pending || role === ''}>
            Send invitations
          </Button>
          <ProblemText {...notice} />
        </form>
      </CardContent>
    </Card>
  );
}
