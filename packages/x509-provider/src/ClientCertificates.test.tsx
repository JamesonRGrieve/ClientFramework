// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHANGED, ClientCertificates } from './ClientCertificates';
import { renderX509 } from './testing.mocks';
import {
  certificateOf,
  emptyX509Store,
  LAPTOP_ID,
  LAPTOP_SUBJECT,
  MAX_ISSUANCES_PER_DAY,
  TEST_CSR,
  x509Fixture,
} from './x509.mocks';

const OLD = '2026-01-01T00:00:00';

describe('ClientCertificates', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the certificates, newest first, a revoked one said so', async () => {
    const view = renderX509(<ClientCertificates />);
    const list = await view.findByRole('list', { name: 'Certificates' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(LAPTOP_SUBJECT);
    expect(rows[0]).toHaveTextContent('Valid until');
    expect(rows[1]).toHaveTextContent('Revoked');
    expect(within(list).getAllByRole('button', { name: /^Revoke / })).toHaveLength(1);
  });

  it('says so when none have been issued', async () => {
    const view = renderX509(<ClientCertificates />, emptyX509Store());
    expect(await view.findByText('No certificates have been issued to you.')).toBeInTheDocument();
  });

  it('issues a certificate for a pasted CSR and shows it with its CA certificate', async () => {
    const user = userEvent.setup();
    const store = emptyX509Store();
    const view = renderX509(<ClientCertificates />, store);
    await user.click(view.getByLabelText('Certificate signing request (PEM)'));
    await user.paste(TEST_CSR);
    await user.type(view.getByLabelText('Days valid (optional)'), '7');
    await user.click(view.getByRole('button', { name: 'Issue' }));
    const issued = await view.findByRole('region', { name: 'New certificate' });
    expect(within(issued).getByLabelText('Certificate')).toHaveValue(store.certificates[0]?.certificate_pem);
    expect(within(issued).getByLabelText('CA certificate')).toBeInTheDocument();
    expect(await view.findByRole('list', { name: 'Certificates' })).toHaveTextContent(LAPTOP_SUBJECT);
  });

  it('checks the CSR is PEM before sending it', async () => {
    const user = userEvent.setup();
    const store = emptyX509Store();
    const view = renderX509(<ClientCertificates />, store);
    await user.type(view.getByLabelText('Certificate signing request (PEM)'), 'not a request');
    await user.click(view.getByRole('button', { name: 'Issue' }));
    expect(await view.findByRole('alert')).toHaveTextContent('Paste the certificate signing request as PEM');
    expect(store.issuedToday).toBe(0);
  });

  it('says how many a day once the cap is reached', async () => {
    const user = userEvent.setup();
    const view = renderX509(<ClientCertificates />, { ...emptyX509Store(), issuedToday: MAX_ISSUANCES_PER_DAY });
    await user.click(view.getByLabelText('Certificate signing request (PEM)'));
    await user.paste(TEST_CSR);
    await user.click(view.getByRole('button', { name: 'Issue' }));
    expect(await view.findByRole('alert')).toHaveTextContent('At most 10 certificates are issued per user per day');
  });

  it('revokes a certificate after asking why', async () => {
    const user = userEvent.setup();
    const store = x509Fixture();
    const view = renderX509(<ClientCertificates />, store);
    await user.click(await view.findByRole('button', { name: `Revoke ${LAPTOP_SUBJECT}` }));
    const dialog = view.getByRole('alertdialog', { name: `Revoke ${LAPTOP_SUBJECT}?` });
    await user.selectOptions(within(dialog).getByLabelText('Why'), 'key_compromise');
    await user.click(within(dialog).getByRole('button', { name: 'Revoke it' }));
    await vi.waitFor(() => {
      expect(certificateOf(store, LAPTOP_ID).revocation_reason).toBe('key_compromise');
    });
    expect(await view.findByRole('list', { name: 'Certificates' })).not.toHaveTextContent(/Valid until/);
  });

  it('refuses a revocation of a certificate changed in another tab, and shows it as it is now', async () => {
    const user = userEvent.setup();
    const store = x509Fixture();
    const view = renderX509(<ClientCertificates />, store);
    await user.click(await view.findByRole('button', { name: `Revoke ${LAPTOP_SUBJECT}` }));
    // Another tab touched it after this one loaded it.
    store.certificates = store.certificates.map((row) => (row.id === LAPTOP_ID ? { ...row, updated_at: OLD } : row));
    await user.click(view.getByRole('button', { name: 'Revoke it' }));
    expect(await view.findByRole('alert')).toHaveTextContent(CHANGED);
    expect(certificateOf(store, LAPTOP_ID).is_revoked).toBe(false);
  });
});
