// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientsFixture, REGISTERED_SECRET } from './clients.mocks';
import { RegisterAppForm } from './RegisterAppForm';
import { renderClients } from './testing.mocks';

const REGISTER = { name: 'Register' };
const REDIRECT_URIS = 'Redirect URIs (one a line)';

describe('RegisterAppForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers a web app that keeps a secret, with the scopes ticked, and hands back the secret', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const onRegistered = vi.fn();
    const view = renderClients(<RegisterAppForm onRegistered={onRegistered} />, store);
    await user.type(view.getByLabelText('App name'), 'Board');
    await user.type(view.getByLabelText(REDIRECT_URIS), 'https://board.example.com/cb{Enter}{Enter}');
    await user.click(await view.findByRole('checkbox', { name: /See your email address/ }));
    await user.click(view.getByRole('button', REGISTER));
    await vi.waitFor(() => {
      expect(onRegistered).toHaveBeenCalledWith(expect.objectContaining({ client_secret: REGISTERED_SECRET }));
    });
    expect(store.registrations).toEqual([
      {
        name: 'Board',
        redirect_uris: ['https://board.example.com/cb'],
        is_confidential: true,
        application_type: 'web',
        allowed_scopes: ['openid', 'email'],
      },
    ]);
  });

  it('registers a native app as public: it can keep no secret', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const view = renderClients(<RegisterAppForm onRegistered={vi.fn()} />, store);
    await user.type(view.getByLabelText('App name'), 'Phone');
    await user.type(view.getByLabelText(REDIRECT_URIS), 'com.example.phone:/cb');
    await user.selectOptions(view.getByLabelText('Kind'), 'native');
    expect(view.getByLabelText('Keeps a secret (server-side)')).toBeDisabled();
    await user.click(view.getByRole('button', REGISTER));
    await vi.waitFor(() => {
      expect(store.registrations[0]).toMatchObject({ application_type: 'native', is_confidential: false });
    });
  });

  it('asks for a name and a redirect URI before it sends anything', async () => {
    const store = clientsFixture();
    const user = userEvent.setup();
    const view = renderClients(<RegisterAppForm onRegistered={vi.fn()} />, store);
    await user.click(view.getByRole('button', REGISTER));
    expect(view.getByRole('alert')).toHaveTextContent('Name the app');
    await user.type(view.getByLabelText('App name'), 'Board');
    await user.click(view.getByRole('button', REGISTER));
    expect(view.getByRole('alert')).toHaveTextContent('redirect URIs');
    expect(store.registrations).toEqual([]);
  });

  it('shows the server’s reason when it refuses the registration', async () => {
    const user = userEvent.setup();
    const onRegistered = vi.fn();
    const view = renderClients(<RegisterAppForm onRegistered={onRegistered} />);
    await user.type(view.getByLabelText('App name'), 'Board');
    await user.type(view.getByLabelText(REDIRECT_URIS), 'http://board.example.com/cb');
    await user.click(view.getByRole('button', REGISTER));
    expect(await view.findByRole('alert')).toHaveTextContent('redirect URI must use https');
    expect(onRegistered).not.toHaveBeenCalled();
  });
});
