// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptySamlStore, OLD_CRM_ID, PAYROLL_ID, providerOf, samlFixture, WIKI_ID } from './saml.mocks';
import { CHANGED_ANY, ServiceProvidersPage } from './ServiceProvidersPage';
import { renderSaml } from './testing.mocks';

describe('ServiceProvidersPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the registered SPs by name, an SP turned off said so, with the IdP metadata link', async () => {
    const view = renderSaml(<ServiceProvidersPage />);
    expect(await view.findByText('Old CRM (off)')).toBeInTheDocument();
    expect(view.getByText('https://payroll.example.com/sp')).toBeInTheDocument();
    expect(view.getByRole('link', { name: 'identity provider metadata' })).toHaveAttribute(
      'href',
      expect.stringContaining('/v1/saml_provider/metadata'),
    );
  });

  it('says so when none are registered', async () => {
    const view = renderSaml(<ServiceProvidersPage />, emptySamlStore());
    expect(await view.findByText('No service providers are registered.')).toBeInTheDocument();
  });

  it('tells anyone but the administrator plainly that the page is not theirs', async () => {
    const view = renderSaml(<ServiceProvidersPage />, { ...samlFixture(), root: false });
    expect(await view.findByRole('alert')).toHaveTextContent('Only the administrator manages SAML service providers.');
    expect(view.queryByRole('button', { name: 'Register a service provider' })).toBeNull();
  });

  it('turns the selected SPs off together', async () => {
    const store = samlFixture();
    const user = userEvent.setup();
    const view = renderSaml(<ServiceProvidersPage />, store);
    await user.click(await view.findByRole('checkbox', { name: 'Select Wiki' }));
    await user.click(view.getByRole('checkbox', { name: 'Select Payroll' }));
    await user.click(view.getByRole('button', { name: 'Turn off' }));
    expect(await view.findByText('Wiki (off)')).toBeInTheDocument();
    expect(providerOf(store, PAYROLL_ID).enabled).toBe(false);
    expect(view.getByText('0 selected')).toBeInTheDocument();
  });

  it('changes none when one selected SP changed since it was loaded', async () => {
    const store = samlFixture();
    const user = userEvent.setup();
    const view = renderSaml(<ServiceProvidersPage />, store);
    await user.click(await view.findByRole('checkbox', { name: 'Select Wiki' }));
    await user.click(view.getByRole('checkbox', { name: 'Select Old CRM' }));
    store.providers = store.providers.map((row) =>
      row.id === OLD_CRM_ID ? { ...row, updated_at: '2026-11-03T00:00:00' } : row,
    );
    await user.click(view.getByRole('button', { name: 'Turn on' }));
    expect(await view.findByRole('alert')).toHaveTextContent(CHANGED_ANY);
    expect(providerOf(store, OLD_CRM_ID).enabled).toBe(false);
    expect(store.batches).toBe(0);
  });

  it('registers an SP', async () => {
    const store = samlFixture();
    const user = userEvent.setup();
    const view = renderSaml(<ServiceProvidersPage />, store);
    await user.click(await view.findByRole('button', { name: 'Register a service provider' }));
    await user.type(view.getByLabelText('Name'), 'Board');
    await user.type(view.getByLabelText('Entity ID'), 'https://board.example.com/saml');
    await user.type(view.getByLabelText('ACS URLs (one a line)'), 'https://board.example.com/acs');
    await user.click(view.getByRole('button', { name: 'Register' }));
    expect(await view.findByRole('checkbox', { name: 'Select Board' })).toBeInTheDocument();
    expect(store.providers.map((row) => row.name)).toContain('Board');
  });

  it('edits an SP in place, guarded by its version', async () => {
    const store = samlFixture();
    const user = userEvent.setup();
    const view = renderSaml(<ServiceProvidersPage />, store);
    await user.click(await view.findByRole('button', { name: 'Edit Wiki' }));
    expect(view.getByRole('form', { name: 'Edit Wiki' })).toBeInTheDocument();
    await user.clear(view.getByLabelText('Name'));
    await user.type(view.getByLabelText('Name'), 'Team wiki');
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(await view.findByRole('button', { name: 'Edit Team wiki' })).toBeInTheDocument();
    expect(providerOf(store, WIKI_ID).name).toBe('Team wiki');
  });

  it('clears an SP’s certificate once it is emptied and the check that needs it is off', async () => {
    const store = samlFixture();
    const user = userEvent.setup();
    const view = renderSaml(<ServiceProvidersPage />, store);
    await user.click(await view.findByRole('button', { name: 'Edit Payroll' }));
    await user.clear(view.getByLabelText('The SP’s certificate (PEM, optional)'));
    await user.click(view.getByRole('button', { name: 'Save' }));
    // Payroll refuses unsigned requests, which needs the certificate: the form says so and sends nothing.
    expect(await view.findByRole('alert')).toHaveTextContent('need the SP’s certificate');
    expect(providerOf(store, PAYROLL_ID).certificate).not.toBeNull();
    await user.click(view.getByRole('checkbox', { name: 'Refuse unsigned requests' }));
    await user.click(view.getByRole('button', { name: 'Save' }));
    // The emptied certificate is sent as null, which clears it (server-framework 5d485601).
    await vi.waitFor(() => {
      expect(providerOf(store, PAYROLL_ID).certificate).toBeNull();
    });
    expect(providerOf(store, PAYROLL_ID).require_signed_requests).toBe(false);
  });

  it('deletes an SP only once confirmed', async () => {
    const store = samlFixture();
    const user = userEvent.setup();
    const view = renderSaml(<ServiceProvidersPage />, store);
    await user.click(await view.findByRole('button', { name: 'Delete Old CRM' }));
    await user.click(view.getByRole('button', { name: 'Delete it' }));
    await vi.waitFor(() => {
      expect(view.queryByRole('button', { name: 'Delete Old CRM' })).toBeNull();
    });
    expect(store.providers.map((row) => row.id)).not.toContain(OLD_CRM_ID);
  });
});
