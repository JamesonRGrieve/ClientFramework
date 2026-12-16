// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import { ApiError, type GuardedSave, useClient, useGuardedSave, useProtectedKey, useTypedSWR } from 'zephyrex';
import { z } from 'zod';
import { type Invitee, InviteeSchema, type TeamInvitation, TeamInvitationSchema } from './teamInvitationsModel';

export interface InvitationWithInvitees {
  invitation: TeamInvitation;
  invitees: Invitee[];
}

const HTTP_BAD_REQUEST = 400;

const invitationsPath = (teamId: string): string => `/v1/team/${encodeURIComponent(teamId)}/invitation`;

const InvitationWithInviteesSchema = TeamInvitationSchema.extend({ invitees: z.array(InviteeSchema).default([]) });

/** Every invitation into the team (all pages), each with who it went to, in one request per page. */
export function useTeamInvitations(teamId: string | undefined): SWRResponse<InvitationWithInvitees[], Error, undefined> {
  const client = useClient();
  const params = { include: 'invitees' };
  return useTypedSWR<InvitationWithInvitees[]>(
    useProtectedKey(teamId === undefined || teamId === '' ? null : invitationsPath(teamId), params),
    async () =>
      (await client.list(invitationsPath(teamId ?? ''), 'invitations', InvitationWithInviteesSchema, params)).map(
        ({ invitees, ...invitation }) => ({ invitation, invitees }),
      ),
  );
}

/** Shown when the server sent nothing because every address was already invited (400 "already invited"). */
export const ALL_ALREADY_INVITED = 'Everyone listed has already been invited.';

/**
 * What an invite did. The server drops the addresses already invited with the same role and sends
 * the rest, answering only the new invitation; who it went to is read back from that invitation.
 * `skipped` is null when that read failed, so it is not known which addresses were dropped.
 */
export interface InviteOutcome {
  sent: string[];
  skipped: string[] | null;
}

const CreatedSchema = z.object({ invitation: z.object({ id: z.string() }) });

export interface InvitationActions {
  /**
   * Invite `emails` into the team with `roleId`; the server emails each address its link.
   * Rejects with `Error(ALL_ALREADY_INVITED)` (its `cause` the `ApiError`) when every address was.
   */
  invite: (teamId: string, roleId: string, emails: string[]) => Promise<InviteOutcome>;
  /** `revoke.save(invitation, {})`, guarded by the invitation as loaded. */
  revoke: GuardedSave<TeamInvitation>;
}

/** The invitation writes. Callers revalidate what they show. */
export function useInvitationActions(): InvitationActions {
  const client = useClient();
  const invite = useCallback(
    async (teamId: string, roleId: string, emails: string[]): Promise<InviteOutcome> => {
      const answer = await client
        .post(invitationsPath(teamId), { invitation: { role_id: roleId, email: emails } })
        .catch((error: unknown) => {
          throw error instanceof ApiError && error.status === HTTP_BAD_REQUEST && error.detail === 'already invited'
            ? new Error(ALL_ALREADY_INVITED, { cause: error })
            : error;
        });
      const { id } = CreatedSchema.parse(answer).invitation;
      const invitees = await client
        .list(`/v1/invitation/${encodeURIComponent(id)}/invitee`, 'invitees', InviteeSchema)
        .catch(() => null);
      if (invitees === null) {
        return { sent: emails, skipped: null };
      }
      const went = new Set(invitees.map(({ email }) => email.toLowerCase()));
      const reached = (email: string): boolean => went.has(email.trim().toLowerCase());
      return { sent: emails.filter(reached), skipped: emails.filter((email) => !reached(email)) };
    },
    [client],
  );
  const revoke = useCallback(
    async (seen: TeamInvitation): Promise<void> => {
      await client.delete(`/v1/invitation/${encodeURIComponent(seen.id)}`, seen);
    },
    [client],
  );
  return { invite, revoke: useGuardedSave(revoke, TeamInvitationSchema) };
}
