// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clientOf,
  clientsFixture,
  emptyClientsStore,
  NATIVE_APP_ID,
  REGISTERED_SECRET,
  ROTATED_SECRET,
  WEB_APP_ID,
  WEB_CLIENT_ID,
} from './clients.mocks';
import { OauthApps } from './OauthApps';
import { renderClients } from './testing.mocks';

const SECRET = 'Client secret';
const DELETE_PHONE_APP = 'Delete Phone App';

describe('OauthApps', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the apps with their ids and redirect URIs; only one that keeps a secret can have a new one', async () => {
    const view = renderClients(<OauthApps />);
    expect(await view.findByText(WEB_CLIENT_ID)).toBeInTheDocument();
    expect(view.getByText('https://notes.example.com/callback')).toBeInTheDocument();
    expect(view.getByText('Public (PKCE) · native')).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'New secret for Notes App' })).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'New secret for Phone App' })).toBeNull();
  });

  it('says so when there are no apps yet', async () => {
    const view = renderClients(<OauthApps />, emptyClientsStore());
    expect(await view.findByText('You have registered no apps.')).toBeInTheDocument();
  });

  it('shows a new app’s secret once, then the form again', async () => {
    const user = userEvent.setup();
    const view = renderClients(<OauthApps />, emptyClientsStore());
    await user.type(await view.findByLabelText('App name'), 'Board');
    await user.type(view.getByLabelText('Redirect URIs (one a line)'), 'https://board.example.com/cb');
    await user.click(view.getByRole('button', { name: 'Register' }));
    expect(await view.findByLabelText(SECRET)).toHaveValue(REGISTERED_SECRET);
    expect(await view.findByRole('button', { name: 'Delete Board' })).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Done' }));
    expect(view.queryByLabelText(SECRET)).toBeNull();
    expect(view.getByRole('form', { name: 'Register an app' })).toBeInTheDocument();
  });

  it('replaces a secret and shows the new one once', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const view = renderClients(<OauthApps />, store);
    await user.click(await view.findByRole('button', { name: 'New secret for Notes App' }));
    expect(await view.findByLabelText(SECRET)).toHaveValue(ROTATED_SECRET);
    expect(store.secretsRotated).toBe(1);
  });

  it('turns an app off, guarded by the app as loaded', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const view = renderClients(<OauthApps />, store);
    await user.click(await view.findByRole('button', { name: 'Turn off Notes App' }));
    expect(await view.findByRole('button', { name: 'Turn on Notes App' })).toBeInTheDocument();
    expect(view.getByText('Notes App (off)')).toBeInTheDocument();
    expect(clientOf(store, WEB_APP_ID).is_enabled).toBe(false);
  });

  it('deletes an app only once confirmed', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const view = renderClients(<OauthApps />, store);
    await user.click(await view.findByRole('button', { name: DELETE_PHONE_APP }));
    await user.click(view.getByRole('button', { name: 'Keep it' }));
    expect(store.clients).toHaveLength(2);
    await user.click(view.getByRole('button', { name: DELETE_PHONE_APP }));
    await user.click(view.getByRole('button', { name: 'Delete the app' }));
    await vi.waitFor(() => {
      expect(view.queryByRole('button', { name: DELETE_PHONE_APP })).toBeNull();
    });
    expect(store.clients.map((row) => row.id)).not.toContain(NATIVE_APP_ID);
  });

  it('changes nothing when the app changed since it was loaded, and says so', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const view = renderClients(<OauthApps />, store);
    const turnOff = await view.findByRole('button', { name: 'Turn off Notes App' });
    store.clients = store.clients.map((row) =>
      row.id === WEB_APP_ID ? { ...row, updated_at: '2026-11-03T00:00:00' } : row,
    );
    await user.click(turnOff);
    expect(await view.findByRole('alert')).toHaveTextContent('The app changed since you loaded it.');
    expect(clientOf(store, WEB_APP_ID).is_enabled).toBe(true);
  });
});
