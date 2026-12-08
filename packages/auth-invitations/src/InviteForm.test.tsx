// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { Role } from 'zephyrex/pages/team';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { InviteForm } from './InviteForm';
import { ALL_ALREADY_INVITED } from './useTeamInvitations';

const SERVER = testConfig.server.baseUrl;
const TEAM = 't1';
const EMAILS = 'Email addresses';
const SEND = 'Send invitations';
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_UNPROCESSABLE = 422;
const ADA = 'ada@example.com';
const GRACE = 'grace@example.com';
const SENT_AT = '2026-12-08T17:00:00';
const INVITEES = '/v1/invitation/inv-9/invitee';
// The server's own 422 text (auth_invitations APP_LEVEL_NEEDS_A_USER, 332afc3c).
const APP_LEVEL_NEEDS_A_USER = 'app-level invitations must name a user until email verification exists';

/**
 * A fetch that answers the invitation routes with `answer`, given the request's URL. The shell also reads the
 * server's extensions: this server runs none, so no extensions banner shows beside the form's own alert.
 */
const serving = (answer: (url: string) => Response): Mock<typeof fetch> =>
  vi.fn<typeof fetch>(async (input) => {
    const url = input instanceof Request ? input.url : input.toString();
    return Promise.resolve(
      url.endsWith('/v1/extension') ? new Response('{"extensions":[]}', { status: HTTP_OK }) : answer(url),
    );
  });

const created = (): Response =>
  new Response(JSON.stringify({ invitation: { id: 'inv-9', created_at: SENT_AT } }), { status: HTTP_CREATED });

/** The server as 332afc3c answers: the new invitation, then who it went to (`reached`; the rest were already invited). */
const inviting =
  (...reached: string[]) =>
  (url: string): Response =>
    url.includes(INVITEES)
      ? new Response(
          JSON.stringify({
            invitees: reached.map((email, index) => ({ id: `e${String(index)}`, email, created_at: SENT_AT })),
            pagination: { has_more: false },
          }),
          { status: HTTP_OK },
        )
      : created();

const refusing = (status: number, detail: string) => (): Response => new Response(JSON.stringify({ detail }), { status });

/** The invitation is made, but who it reached cannot be read. */
const unreadable = (url: string): Response => (url.includes(INVITEES) ? refusing(HTTP_NOT_FOUND, 'Not found')() : created());

const ROLES: Role[] = [
  { id: 'r-user', name: 'user', friendly_name: 'User', parent_id: null, team_id: null },
  { id: 'r-admin', name: 'admin', friendly_name: 'Admin', parent_id: 'r-user', team_id: null },
];

const renderForm = (onInvited = vi.fn(async () => Promise.resolve())): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <InviteForm teamId={TEAM} roles={ROLES} onInvited={onInvited} />
    </TestWrapper>,
  );

const send = async (view: ReturnType<typeof render>, emails: string): Promise<void> => {
  const user = userEvent.setup();
  await user.type(view.getByLabelText(EMAILS), emails);
  await user.click(view.getByRole('button', { name: SEND }));
};

describe('InviteForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('invites every address with the chosen role, then refreshes the list', async () => {
    const fetchMock = serving(inviting(ADA, GRACE));
    vi.stubGlobal('fetch', fetchMock);
    const onInvited = vi.fn(async () => Promise.resolve());
    const user = userEvent.setup();
    const view = renderForm(onInvited);
    await user.type(view.getByLabelText(EMAILS), `Ada@Example.com, ${GRACE}`);
    await user.selectOptions(view.getByLabelText('Role'), 'r-admin');
    await user.click(view.getByRole('button', { name: SEND }));
    expect(await view.findByRole('status')).toHaveTextContent(`Invited ${ADA}, ${GRACE}.`);
    expect(view.getByRole('status')).not.toHaveTextContent('Already invited');
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER}/v1/team/${TEAM}/invitation`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ invitation: { role_id: 'r-admin', email: [ADA, GRACE] } }),
      }),
    );
    expect(onInvited).toHaveBeenCalled();
    expect(view.getByLabelText(EMAILS)).toHaveValue('');
  });

  it('says which addresses went out when some were already invited', async () => {
    vi.stubGlobal('fetch', serving(inviting(GRACE)));
    const view = renderForm();
    await send(view, `${ADA}, ${GRACE}`);
    expect(await view.findByRole('status')).toHaveTextContent(
      `Invited ${GRACE}. Already invited, so not sent again: ${ADA}.`,
    );
  });

  it('says so when every address was already invited, and sends nothing more', async () => {
    const fetchMock = serving(refusing(HTTP_BAD_REQUEST, 'already invited'));
    vi.stubGlobal('fetch', fetchMock);
    const onInvited = vi.fn(async () => Promise.resolve());
    const view = renderForm(onInvited);
    await send(view, ADA);
    expect(await view.findByRole('alert')).toHaveTextContent(ALL_ALREADY_INVITED);
    expect(onInvited).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining(INVITEES), expect.anything());
  });

  it('still reports the invite when who it reached cannot be read', async () => {
    vi.stubGlobal('fetch', serving(unreadable));
    const view = renderForm();
    await send(view, `${ADA}, ${GRACE}`);
    expect(await view.findByRole('status')).toHaveTextContent(
      'Invitations sent. Anyone already invited with this role was skipped.',
    );
  });

  it('preselects the lowest role', () => {
    const view = renderForm();
    expect(view.getByLabelText('Role')).toHaveValue('r-user');
  });

  it('explains a bad address without sending anything', async () => {
    const fetchMock = serving(created);
    vi.stubGlobal('fetch', fetchMock);
    const view = renderForm();
    await send(view, 'not-an-address');
    expect(await view.findByRole('alert')).toHaveTextContent('Not an email address: not-an-address');
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/invitation'), expect.anything());
  });

  it('shows the server’s refusal', async () => {
    vi.stubGlobal('fetch', serving(refusing(HTTP_FORBIDDEN, 'Cannot invite to a role above your own')));
    const view = renderForm();
    await send(view, ADA);
    expect(await view.findByRole('alert')).toHaveTextContent('Cannot invite to a role above your own');
  });

  it('shows the server’s reason for a 422', async () => {
    vi.stubGlobal('fetch', serving(refusing(HTTP_UNPROCESSABLE, APP_LEVEL_NEEDS_A_USER)));
    const view = renderForm();
    await send(view, ADA);
    expect(await view.findByRole('alert')).toHaveTextContent(APP_LEVEL_NEEDS_A_USER);
  });
});
