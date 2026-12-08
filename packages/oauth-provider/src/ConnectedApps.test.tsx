// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, type RenderResult, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { ConnectedApps } from './ConnectedApps';
import { type Grant, GRANTS_ENDPOINT } from './oauthProviderApi';

const ENDPOINT = `${testConfig.server.baseUrl}${GRANTS_ENDPOINT}`;
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_PRECONDITION_FAILED = 412;

const REVOKE_NOTES = 'Revoke Notes App';

const json = (body: object, status = HTTP_OK): Response => new Response(JSON.stringify(body), { status });

const renderApps = (): RenderResult =>
  render(
    <TestWrapper>
      <ConnectedApps />
    </TestWrapper>,
  );

describe('ConnectedApps', () => {
  let grants: Grant[];

  beforeEach(() => {
    grants = [
      {
        id: 'g1',
        client_id: 'c1',
        client_name: 'Notes App',
        scopes: 'openid email',
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-11-01T00:00:00Z',
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'DELETE' && url === `${ENDPOINT}/g1`) {
          // As the server: an If-Match names the grant as read; a stale one revokes nothing.
          const current = grants.find((grant) => grant.id === 'g1');
          const sent = new Headers(init.headers).get('If-Match');
          if (current !== undefined && sent !== `"${current.updated_at ?? current.created_at}"`) {
            return Promise.resolve(json({ detail: 'Stale', current }, HTTP_PRECONDITION_FAILED));
          }
          grants = grants.filter((grant) => grant.id !== 'g1');
          return Promise.resolve(new Response(null, { status: HTTP_NO_CONTENT }));
        }
        if (url.startsWith(ENDPOINT)) {
          return Promise.resolve(json({ oauth_grants: grants, pagination: { has_more: false } }));
        }
        // The rest of the app shell's requests.
        return Promise.resolve(json({}));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the apps let in, with what each may do in plain words', async () => {
    const view = renderApps();
    const list = await view.findByRole('list', { name: 'Connected apps' });
    expect(within(list).getByText('Notes App')).toBeInTheDocument();
    expect(within(list).getByText('Know which account is yours')).toBeInTheDocument();
    expect(within(list).getByText('See your email address')).toBeInTheDocument();
  });

  it('says when no app can use the account', async () => {
    grants = [];
    const view = renderApps();
    expect(await view.findByText('No apps can use your account.')).toBeInTheDocument();
  });

  it('revokes only once confirmed', async () => {
    const user = userEvent.setup();
    const view = renderApps();
    await user.click(await view.findByRole('button', { name: REVOKE_NOTES }));
    const confirm = view.getByRole('alertdialog', { name: 'Revoke Notes App?' });
    await user.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(grants).toHaveLength(1);
    await user.click(view.getByRole('button', { name: REVOKE_NOTES }));
    await user.click(view.getByRole('button', { name: 'Revoke access' }));
    expect(await view.findByText('No apps can use your account.')).toBeInTheDocument();
    expect(grants).toHaveLength(0);
  });

  it('revokes a grant changed elsewhere only when asked again', async () => {
    const user = userEvent.setup();
    const view = renderApps();
    await user.click(await view.findByRole('button', { name: REVOKE_NOTES }));
    // Widened on another device after the page read it.
    grants = grants.map((grant) => ({ ...grant, scopes: 'openid email profile', updated_at: '2026-12-08T09:00:00Z' }));
    await user.click(view.getByRole('button', { name: 'Revoke access' }));
    expect(await view.findByText('Someone changed this after you opened it')).toBeInTheDocument();
    expect(grants).toHaveLength(1);
    await user.click(view.getByRole('button', { name: 'Revoke anyway' }));
    await vi.waitFor(() => {
      expect(grants).toHaveLength(0);
    });
  });
});
