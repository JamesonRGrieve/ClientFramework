// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { ApiError, clearCookie, RateLimitError, setActiveTeam, useClient } from 'zephyrex';
import { z } from 'zod';
import type { InvitationAnswer } from './invitationsModel';

/** Set by the auth middleware from an invite link (`?code=…&email=…&team=…`); answered here. */
export const INVITATION_COOKIE = 'invitation';
/** The team's name from the same link, shown before the invitation is answered. */
const TEAM_COOKIE = 'team';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const MS_PER_SECOND = 1000;

/** Answers an invitation by its code, for the user signed in. */
export const INVITATION_ANSWER_ENDPOINT = '/v1/user/invitation/answer';

export const LINK_EXPIRED = 'This invitation link has expired or was already used.';

const NamedSchema = z.object({ id: z.string(), name: z.string() });

/** The answer's body: the invitation, and for an acceptance the team and role joined. */
const CodeAnswerSchema = z.object({
  team: NamedSchema.nullable().optional(),
  role: z.object({ name: z.string() }).nullable().optional(),
});

/** How answering a link's invitation settled, or why it has not yet. */
export type LinkOutcome =
  | { kind: 'joined'; team: { id: string; name: string } | null; role: string | null }
  | { kind: 'declined' }
  | { kind: 'dismissed' }
  | { kind: 'expired' }
  | { kind: 'member' }
  | { kind: 'retry'; problem: string };

const readCookie = (name: string): string => {
  if (typeof document === 'undefined') {
    return '';
  }
  const prefix = `${name}=`;
  const found = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return found === undefined ? '' : decodeURIComponent(found.slice(prefix.length));
};

/** The middleware sets these host-only on '/', so that is where they are cleared. */
const clearLinkCookies = (): void => {
  for (const name of [INVITATION_COOKIE, TEAM_COOKIE]) {
    clearCookie(name);
  }
};

const settled = (outcome: LinkOutcome): LinkOutcome => {
  clearLinkCookies();
  return outcome;
};

/**
 * The answer to a refused request. The link is kept in every case: only an acceptance or a decline that went
 * through forgets it (operator, 2026-12-26, card 255: "Only accept or decline"). A 404 on an acceptance is a
 * link that has expired or was used; a 409 is a team the user is already in. A decline's 404 means the account
 * holds no row it may decline: an invitation emailed to an address is that address's, and only an account that
 * has proved that email answers it (server-framework 72120bf7); the invitation stays open until it expires.
 */
function refusal<E>(error: E, action: InvitationAnswer): LinkOutcome {
  if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
    return { kind: action === 'decline' ? 'dismissed' : 'expired' };
  }
  if (error instanceof ApiError && error.status === HTTP_CONFLICT) {
    return { kind: 'member' };
  }
  if (error instanceof RateLimitError) {
    const seconds = Math.max(1, Math.ceil(error.retryAfterMs / MS_PER_SECOND));
    return { kind: 'retry', problem: `Too many tries just now. Wait ${String(seconds)} s, then try again.` };
  }
  return { kind: 'retry', problem: error instanceof Error ? error.message : 'The invitation could not be answered.' };
}

export interface InvitationLink {
  /** The link's code, or '' when the user came here without one (or it is answered). */
  code: string;
  /** The team's name as the link gave it, or ''. */
  teamName: string;
  /** Answer the link's invitation by its code. An acceptance or decline that went through forgets the link; every refusal or failure keeps it. */
  answer: (action: InvitationAnswer) => Promise<LinkOutcome>;
}

// The cookies are read again on every render; nothing needs to hear about changes between renders.
const ignoreChanges = (): (() => void) => () => undefined;
const readCode = (): string => readCookie(INVITATION_COOKIE);
const readTeamName = (): string => readCookie(TEAM_COOKIE);
const noneOnServer = (): string => '';

/**
 * The invitation the user arrived with from an invite link, answered by its code (POST
 * /v1/user/invitation/answer, server-framework d803a2d7). An invitation sent to an email address is listed only
 * for an account that has proved that email (72120bf7), and then without its code; for any other account the
 * link's code is the only way to it. A code carries no version, so the answer sends no If-Match.
 * `onSettled` refreshes what the page shows once the answer is settled (which re-renders without the link).
 */
export function useInvitationLink(onSettled: () => Promise<unknown>): InvitationLink {
  const client = useClient();
  // The browser's cookies: the server, and the browser while hydrating, render none.
  const code = useSyncExternalStore(ignoreChanges, readCode, noneOnServer);
  const teamName = useSyncExternalStore(ignoreChanges, readTeamName, noneOnServer);

  const answer = useCallback(
    async (action: InvitationAnswer): Promise<LinkOutcome> => {
      let outcome: LinkOutcome;
      try {
        const answered = CodeAnswerSchema.parse(
          await client.post(INVITATION_ANSWER_ENDPOINT, { invitation_code: code, action }),
        );
        const team = answered.team ?? null;
        if (action === 'accept' && team !== null) {
          // Joining a team puts the user in it, as choosing it in the team switcher would.
          setActiveTeam(team.id);
        }
        outcome = settled(
          action === 'accept' ? { kind: 'joined', team, role: answered.role?.name ?? null } : { kind: 'declined' },
        );
      } catch (error) {
        outcome = refusal(error, action);
      }
      if (outcome.kind !== 'retry') {
        // The answer stands whether or not the refresh succeeds; a failed read shows on its own list.
        await onSettled().catch(() => undefined);
      }
      return outcome;
    },
    [client, code, onSettled],
  );

  return { code, teamName, answer };
}
