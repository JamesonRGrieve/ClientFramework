// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { Role } from 'zephyrex/pages/team';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { InviteForm } from './InviteForm';

const SERVER = testConfig.server.baseUrl;
const TEAM = 't1';
const EMAILS = 'Email addresses';
const SEND = 'Send invitations';
const HTTP_CREATED = 201;
const HTTP_FORBIDDEN = 403;
const HTTP_OK = 200;

/**
 * A fetch that answers the invitation routes with `answer`. The shell also reads the server's extensions:
 * this server runs none, so no extensions banner shows beside the form's own alert.
 */
const serving = (answer: () => Response): Mock<typeof fetch> =>
  vi.fn<typeof fetch>(async (input) =>
    Promise.resolve(
      (input instanceof Request ? input.url : input.toString()).endsWith('/v1/extension')
        ? new Response('{"extensions":[]}', { status: HTTP_OK })
        : answer(),
    ),
  );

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

describe('InviteForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('invites every address with the chosen role, then refreshes the list', async () => {
    const fetchMock = serving(() => new Response('{}', { status: HTTP_CREATED }));
    vi.stubGlobal('fetch', fetchMock);
    const onInvited = vi.fn(async () => Promise.resolve());
    const user = userEvent.setup();
    const view = renderForm(onInvited);
    await user.type(view.getByLabelText(EMAILS), 'Ada@Example.com, grace@example.com');
    await user.selectOptions(view.getByLabelText('Role'), 'r-admin');
    await user.click(view.getByRole('button', { name: SEND }));
    expect(await view.findByRole('status')).toHaveTextContent('Invited ada@example.com, grace@example.com.');
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER}/v1/team/${TEAM}/invitation`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ invitation: { role_id: 'r-admin', email: ['ada@example.com', 'grace@example.com'] } }),
      }),
    );
    expect(onInvited).toHaveBeenCalled();
    expect(view.getByLabelText(EMAILS)).toHaveValue('');
  });

  it('preselects the lowest role', () => {
    const view = renderForm();
    expect(view.getByLabelText('Role')).toHaveValue('r-user');
  });

  it('explains a bad address without sending anything', async () => {
    const fetchMock = serving(() => new Response('{}', { status: HTTP_CREATED }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const view = renderForm();
    await user.type(view.getByLabelText(EMAILS), 'not-an-address');
    await user.click(view.getByRole('button', { name: SEND }));
    expect(await view.findByRole('alert')).toHaveTextContent('Not an email address: not-an-address');
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/invitation'), expect.anything());
  });

  it('shows the server’s refusal', async () => {
    vi.stubGlobal(
      'fetch',
      serving(() => new Response('{"detail":"Cannot invite to a role above your own"}', { status: HTTP_FORBIDDEN })),
    );
    const user = userEvent.setup();
    const view = renderForm();
    await user.type(view.getByLabelText(EMAILS), 'ada@example.com');
    await user.click(view.getByRole('button', { name: SEND }));
    expect(await view.findByRole('alert')).toHaveTextContent('Cannot invite to a role above your own');
  });
});
