// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
/**
 * An invite link's code, end to end in the client: the auth middleware remembers it (signed in or
 * not), sign-in leaves it, and the account page answers by it. It is forgotten once accepted,
 * declined, or no longer usable (expired or used, already a member, not this account's to
 * decline); a failed request keeps it (operator, 2026-12-26, card 255: a test for the whole path;
 * "When it can't be used").
 */
import { act, renderHook } from '@testing-library/react';
import { createAuthMiddleware } from '@zephyrex/auth/auth.middleware';
import { signedInDestination } from '@zephyrex/auth/lib/afterSignIn';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setActiveTeam } from 'zephyrex';
import { TestWrapper as wrapper, testConfig } from 'zephyrex/testing';
import type { InvitationAnswer } from './invitationsModel';
import { INVITATION_ANSWER_ENDPOINT, INVITATION_COOKIE, type LinkOutcome, useInvitationLink } from './useInvitationLink';

const ORIGIN = 'https://app.example.com';
const AUTH = { authPath: '/user', manage: { path: '/manage' } };
const ACCOUNT_PAGE = `${AUTH.authPath}${AUTH.manage.path}`;
const ANSWER_URL = `${testConfig.server.baseUrl}${INVITATION_ANSWER_ENDPOINT}`;
const CODE = 'Kq7vX2mN8pR4tW6yZ1bC3dF5';
const LINK = `/?code=${CODE}&email=Ada@Example.com&team=Alpha`;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;
const JOINED = { invitation: { id: 'inv-1' }, team: { id: 'team-alpha', name: 'Alpha' }, role: { name: 'Member' } };
const LINK_COOKIES = [INVITATION_COOKIE, 'email', 'team', 'href'];

const middleware = createAuthMiddleware({ authPath: AUTH.authPath, apiBase: 'https://api.example.com', privateRoutes: [] });

const cookie = (name: string): string | undefined =>
  document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Follows the invite link (with a session cookie when signed in) and keeps what the response set, as a browser would. */
const followLink = async (session?: string): Promise<string | null> => {
  const request = new NextRequest(`${ORIGIN}${LINK}`);
  if (session !== undefined) {
    request.cookies.set('zx_session', session);
  }
  const { response } = await middleware(request);
  for (const { name, value } of response.cookies.getAll()) {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/`;
  }
  const location = response.headers.get('location');
  return location === null ? null : new URL(location).pathname;
};

/** The JSON a request was sent with; undefined when it had no text body. */
const sentJson = (init?: RequestInit): unknown => (typeof init?.body === 'string' ? JSON.parse(init.body) : undefined);

/** The server answering the code with `status`; every other read gets an empty body. What the code was sent with. */
const serving = (status: number, body: object): RequestInit[] => {
  const sent: RequestInit[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url !== ANSWER_URL) {
        return Promise.resolve(new Response('{}', { status: HTTP_OK }));
      }
      sent.push(init);
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    }),
  );
  return sent;
};

/** The account page answering the link it finds. */
const answerOnAccountPage = async (action: InvitationAnswer): Promise<{ code: string; outcome: LinkOutcome }> => {
  const { result } = renderHook(() => useInvitationLink(async () => Promise.resolve()), { wrapper });
  const { code } = result.current;
  const outcome: LinkOutcome = await act(async () => result.current.answer(action));
  return { code, outcome };
};

describe('an invite link’s code, from the link to the answer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const name of LINK_COOKIES) {
      document.cookie = `${name}=; Max-Age=0; path=/`;
    }
    setActiveTeam('');
  });

  it('signed out: kept through sign-in, sent with the acceptance, then forgotten', async () => {
    expect(await followLink()).toBe(AUTH.authPath);
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);

    expect(signedInDestination(AUTH)).toBe(ACCOUNT_PAGE);
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);

    const sent = serving(HTTP_OK, JOINED);
    const { code, outcome } = await answerOnAccountPage('accept');
    expect(code).toBe(CODE);
    expect(sentJson(sent[0])).toEqual({ invitation_code: CODE, action: 'accept' });
    expect(outcome.kind).toBe('joined');
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
  });

  it('already signed in: kept on the way to the account page, sent with the decline, then forgotten', async () => {
    expect(await followLink('sess-1')).toBe(ACCOUNT_PAGE);
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);

    const sent = serving(HTTP_OK, {});
    const { code, outcome } = await answerOnAccountPage('decline');
    expect(code).toBe(CODE);
    expect(sentJson(sent[0])).toEqual({ invitation_code: CODE, action: 'decline' });
    expect(outcome.kind).toBe('declined');
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
  });

  it.each([
    [HTTP_NOT_FOUND, 'accept', 'expired'],
    [HTTP_CONFLICT, 'accept', 'member'],
    [HTTP_NOT_FOUND, 'decline', 'dismissed'],
  ] as const)('forgotten once it can’t be used: a %i on %s settles as %s', async (status, action, kind) => {
    await followLink('sess-1');
    serving(status, { detail: 'refused' });
    const { outcome } = await answerOnAccountPage(action);
    expect(outcome.kind).toBe(kind);
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
  });

  it('kept when the answer doesn’t go through, so it can be answered again', async () => {
    await followLink('sess-1');
    serving(HTTP_SERVER_ERROR, { detail: 'Down for a moment' });
    const { outcome } = await answerOnAccountPage('accept');
    expect(outcome.kind).toBe('retry');
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    // A second sign-in still leads to the account page to answer it.
    expect(signedInDestination(AUTH)).toBe(ACCOUNT_PAGE);
  });
});
