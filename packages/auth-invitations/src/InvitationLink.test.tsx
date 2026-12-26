// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeTeamId, DEFAULT_AUTH_PATH, MANAGE_PAGE, setActiveTeam, YOUR_TEAMS_ANCHOR } from 'zephyrex';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { PendingInvitations } from './Invitations';
import { INVITATION_ANSWER_ENDPOINT, INVITATION_COOKIE, LINK_EXPIRED } from './useInvitationLink';

const SERVER = testConfig.server.baseUrl;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const CODE = 'Kq7vX2mN8pR4tW6yZ1bC3dF5';
const FOLLOWED = 'The invitation you followed';
const ACCEPT = 'Accept';

interface Sent {
  url: string;
  init: RequestInit;
}

/** The server as 332afc3c answers: `reply` for the code, no listed invitations, and no extensions. */
const serving = (reply: () => Promise<Response>): Sent[] => {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      if (url === `${SERVER}${INVITATION_ANSWER_ENDPOINT}`) {
        return reply();
      }
      const body = url.endsWith('/v1/user/invitation')
        ? { invitations: [] }
        : url.endsWith('/v1/extension')
          ? { extensions: [] }
          : {};
      return Promise.resolve(new Response(JSON.stringify(body), { status: HTTP_OK }));
    }),
  );
  return sent;
};

const answering =
  (status: number, body: object = { detail: 'refused' }, headers: HeadersInit = {}) =>
  async () =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers }));

const JOINED = { invitation: { id: 'inv-1' }, team: { id: 'team-alpha', name: 'Alpha' }, role: { name: 'Member' } };

const cookie = (name: string): string | undefined =>
  document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

const renderInvitations = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <PendingInvitations />
    </TestWrapper>,
  );

const answer = async (view: ReturnType<typeof render>, button: string): Promise<void> => {
  const followed = await view.findByRole('region', { name: FOLLOWED });
  await userEvent.setup().click(within(followed).getByRole('button', { name: button }));
};

const answers = (sent: Sent[]): Sent[] => sent.filter(({ url }) => url.endsWith(INVITATION_ANSWER_ENDPOINT));

describe('InvitationLink', () => {
  beforeEach(() => {
    document.cookie = `${INVITATION_COOKIE}=${CODE}; path=/`;
    document.cookie = 'team=Alpha; path=/';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = `${INVITATION_COOKIE}=; Max-Age=0; path=/`;
    document.cookie = 'team=; Max-Age=0; path=/';
    setActiveTeam('');
  });

  it('accepts by the link’s code, with no If-Match, joins the team and forgets the link', async () => {
    const sent = serving(answering(HTTP_OK, JOINED));
    const view = renderInvitations();
    expect(await view.findByText('You were invited to join Alpha.')).toBeInTheDocument();
    await answer(view, ACCEPT);
    expect(await view.findByText('You joined Alpha as Member.')).toHaveAttribute('role', 'status');
    // .at(0) is T | undefined under both the base and the strict tsconfig (noUncheckedIndexedAccess),
    // so the ?. is neither unnecessary (lint) nor missing (strict ratchet).
    const accept = answers(sent).at(0);
    expect(accept?.init.method).toBe('POST');
    expect(accept?.init.body).toBe(JSON.stringify({ invitation_code: CODE, action: 'accept' }));
    expect(new Headers(accept?.init.headers).get('If-Match')).toBeNull();
    expect(activeTeamId()).toBe('team-alpha');
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
    expect(view.queryByRole('region', { name: FOLLOWED })).not.toBeInTheDocument();
  });

  it('declines by the code and forgets the link', async () => {
    const sent = serving(answering(HTTP_OK, { invitation: { id: 'inv-1' } }));
    const view = renderInvitations();
    await answer(view, 'Decline');
    expect(await view.findByText('Invitation declined.')).toHaveAttribute('role', 'status');
    expect(answers(sent)[0]?.init.body).toBe(JSON.stringify({ invitation_code: CODE, action: 'decline' }));
    expect(activeTeamId()).toBeNull();
    expect(cookie(INVITATION_COOKIE)).toBeUndefined();
  });

  it('says an unknown, expired or used code is spent, and keeps the link (only accept or decline forgets it)', async () => {
    serving(answering(HTTP_NOT_FOUND, { detail: 'Invitation not found' }));
    const view = renderInvitations();
    await answer(view, ACCEPT);
    expect(await view.findByText(LINK_EXPIRED)).toHaveAttribute('role', 'alert');
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    expect(view.getByRole('region', { name: FOLLOWED })).toBeInTheDocument();
  });

  it('keeps the link when the account has no row of its own to decline', async () => {
    serving(answering(HTTP_NOT_FOUND, { detail: 'Invitation not found' }));
    const view = renderInvitations();
    await answer(view, 'Decline');
    const said = await view.findByText('You did not join Alpha. The invitation stays open until it expires.');
    expect(said).toHaveAttribute('role', 'status');
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
  });

  it('says the user is already a member of the link’s team, and keeps the link', async () => {
    serving(answering(HTTP_CONFLICT, { detail: 'already a member' }));
    const view = renderInvitations();
    await answer(view, ACCEPT);
    const said = await view.findByText(/You’re already a member of Alpha./);
    expect(said).toHaveAttribute('role', 'status');
    expect(within(said).getByRole('link', { name: 'See your teams' })).toHaveAttribute(
      'href',
      `${testConfig.auth?.authPath ?? DEFAULT_AUTH_PATH}${MANAGE_PAGE}#${YOUR_TEAMS_ANCHOR}`,
    );
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
  });

  it('keeps the link to try again when rate-limited', async () => {
    // The client retries a 429 itself first; Retry-After 0 keeps those retries instant.
    const sent = serving(answering(HTTP_TOO_MANY, { detail: 'Too many requests' }, { 'Retry-After': '0' }));
    const view = renderInvitations();
    await answer(view, ACCEPT);
    expect(await view.findByText('Too many tries just now. Wait 1 s, then try again.')).toHaveAttribute('role', 'alert');
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    expect(within(view.getByRole('region', { name: FOLLOWED })).getByRole('button', { name: ACCEPT })).toBeEnabled();
    expect(answers(sent).length).toBeGreaterThan(1);
  });

  it('keeps the link to try again when the request never reached the server', async () => {
    serving(async () => Promise.reject(new TypeError('Failed to fetch')));
    const view = renderInvitations();
    await answer(view, ACCEPT);
    expect(await view.findByRole('alert')).toBeInTheDocument();
    expect(cookie(INVITATION_COOKIE)).toBe(CODE);
    expect(view.getByRole('region', { name: FOLLOWED })).toBeInTheDocument();
  });

  it('shows nothing for someone who came without a link', async () => {
    document.cookie = `${INVITATION_COOKIE}=; Max-Age=0; path=/`;
    const sent = serving(answering(HTTP_OK, JOINED));
    const view = renderInvitations();
    expect(await view.findByText('You have no pending invitations.')).toBeInTheDocument();
    expect(view.queryByRole('region', { name: FOLLOWED })).not.toBeInTheDocument();
    expect(answers(sent)).toHaveLength(0);
  });
});
