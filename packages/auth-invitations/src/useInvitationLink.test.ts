// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { activeTeamId, setActiveTeam } from 'zephyrex';
import { TestWrapper as wrapper, testConfig } from 'zephyrex/testing';
import type { InvitationAnswer } from './invitationsModel';
import { INVITATION_ANSWER_ENDPOINT, INVITATION_COOKIE, type LinkOutcome, useInvitationLink } from './useInvitationLink';

const ANSWER_URL = `${testConfig.server.baseUrl}${INVITATION_ANSWER_ENDPOINT}`;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const CODE = 'Kq7vX2mN8pR4tW6yZ1bC3dF5';
const TEAM_COOKIE = 'team';
const TEAM_ID = 'team-alpha';
const TEAM_NAME = 'Alpha';
const JOINED = { invitation: { id: 'inv-1' }, team: { id: TEAM_ID, name: TEAM_NAME }, role: { name: 'Member' } };

/** The server answering the code with `answer`, and every other read with an empty body; what the code was sent with. */
const serving = (answer: () => Promise<Response>): RequestInit[] => {
  const sent: RequestInit[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url !== ANSWER_URL) {
        return Promise.resolve(new Response('{}', { status: HTTP_OK }));
      }
      sent.push(init);
      return answer();
    }),
  );
  return sent;
};

const answering =
  (status: number, body: object): (() => Promise<Response>) =>
  async () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

const cookie = (name: string): string | undefined =>
  document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

type Settled = Mock<() => Promise<unknown>>;

const refreshing = (): Settled => vi.fn<() => Promise<unknown>>(async () => Promise.resolve());

const answered = async (
  action: InvitationAnswer,
  onSettled: Settled = refreshing(),
): Promise<{ outcome: LinkOutcome; onSettled: Settled }> => {
  const { result } = renderHook(() => useInvitationLink(onSettled), { wrapper });
  const outcome: LinkOutcome = await act(async () => result.current.answer(action));
  return { outcome, onSettled };
};

describe('useInvitationLink', () => {
  beforeEach(() => {
    document.cookie = `${INVITATION_COOKIE}=${CODE}; path=/`;
    document.cookie = `${TEAM_COOKIE}=Alpha; path=/`;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = `${INVITATION_COOKIE}=; Max-Age=0; path=/`;
    document.cookie = `${TEAM_COOKIE}=; Max-Age=0; path=/`;
    setActiveTeam('');
  });

  it('reads the link’s code and team name from the cookies', () => {
    serving(answering(HTTP_OK, JOINED));
    const { result } = renderHook(() => useInvitationLink(async () => Promise.resolve()), { wrapper });
    expect(result.current.code).toBe(CODE);
    expect(result.current.teamName).toBe(TEAM_NAME);
  });

  it('has no code for someone who came without a link', () => {
    document.cookie = `${INVITATION_COOKIE}=; Max-Age=0; path=/`;
    document.cookie = `${TEAM_COOKIE}=; Max-Age=0; path=/`;
    serving(answering(HTTP_OK, JOINED));
    const { result } = renderHook(() => useInvitationLink(async () => Promise.resolve()), { wrapper });
    expect(result.current.code).toBe('');
    expect(result.current.teamName).toBe('');
  });

  it('accepts by the code with no If-Match, opens the team, forgets the link and refreshes', async () => {
    const sent = serving(answering(HTTP_OK, JOINED));
    const { outcome, onSettled } = await answered('accept');
    expect(outcome).toEqual({ kind: 'joined', team: { id: TEAM_ID, name: TEAM_NAME }, role: 'Member' });
    // .at(0): T | undefined under the base and strict tsconfigs alike, so ?. satisfies lint and strict.
    const init = sent.at(0);
    expect(init?.body).toBe(JSON.stringify({ invitation_code: CODE, action: 'accept' }));
    expect(new Headers(init?.headers).get('If-Match')).toBeNull();
    expect(activeTeamId()).toBe(TEAM_ID);
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
    expect(cookie(TEAM_COOKIE)).toBeUndefined();
    expect(onSettled).toHaveBeenCalledOnce();
  });

  it('declines without opening the team', async () => {
    serving(answering(HTTP_OK, { invitation: { id: 'inv-1' } }));
    const { outcome, onSettled } = await answered('decline');
    expect(outcome).toEqual({ kind: 'declined' });
    expect(activeTeamId()).toBeNull();
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
    expect(onSettled).toHaveBeenCalledOnce();
  });

  it.each([
    [HTTP_NOT_FOUND, 'expired'],
    [HTTP_CONFLICT, 'member'],
  ] as const)('settles a %i as %s and keeps the link: only an acceptance or a decline forgets it', async (status, kind) => {
    serving(answering(status, { detail: 'refused' }));
    const { outcome, onSettled } = await answered('accept');
    expect(outcome).toEqual({ kind });
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    expect(onSettled).toHaveBeenCalledOnce();
  });

  it('keeps the link when a decline finds no row of the account’s own', async () => {
    serving(answering(HTTP_NOT_FOUND, { detail: 'Invitation not found' }));
    const { outcome, onSettled } = await answered('decline');
    expect(outcome).toEqual({ kind: 'dismissed' });
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    expect(onSettled).toHaveBeenCalledOnce();
  });

  it('keeps the link to try again when the request never reached the server', async () => {
    serving(async () => Promise.reject(new TypeError('Failed to fetch')));
    const { outcome, onSettled } = await answered('accept');
    expect(outcome.kind).toBe('retry');
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    expect(onSettled).not.toHaveBeenCalled();
  });

  it('keeps the answer when the refresh after it fails', async () => {
    serving(answering(HTTP_OK, JOINED));
    const failing: Settled = vi.fn<() => Promise<unknown>>(async () => Promise.reject(new Error('offline')));
    const { outcome } = await answered('accept', failing);
    expect(outcome.kind).toBe('joined');
  });
});
