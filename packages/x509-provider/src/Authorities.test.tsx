// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Authorities } from './Authorities';
import { renderX509 } from './testing.mocks';
import { emptyX509Store, FORBIDDEN_DETAIL, TEST_CERTIFICATE, TEST_KEY, x509Fixture } from './x509.mocks';

const GENERATE = 'Generate a CA';
const NAME = 'Name';
const COMMON_NAME = 'Common name';

describe('Authorities', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the CAs, the issuing one first, each with its certificate and revocation list', async () => {
    const view = renderX509(<Authorities />);
    const list = await view.findByRole('list', { name: 'Certificate authorities' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Example CA (issuing)');
    expect(rows[1]).toHaveTextContent('Retired CA (off)');
    expect(within(list).getByRole('link', { name: 'Example CA revocation list' })).toHaveAttribute(
      'href',
      expect.stringContaining('/v1/x509_provider/crl/'),
    );
  });

  it('says so when there is none', async () => {
    const view = renderX509(<Authorities />, emptyX509Store());
    expect(await view.findByText('There is no certificate authority yet.')).toBeInTheDocument();
  });

  it('generates a CA, and lists it', async () => {
    const user = userEvent.setup();
    const store = emptyX509Store();
    const view = renderX509(<Authorities />, store);
    await user.click(view.getByRole('button', { name: GENERATE }));
    const form = view.getByRole('form', { name: GENERATE });
    await user.type(within(form).getByLabelText(NAME), 'Lab CA');
    await user.type(within(form).getByLabelText(COMMON_NAME), 'Lab');
    await user.selectOptions(within(form).getByLabelText('Key type'), 'rsa-4096');
    await user.click(within(form).getByRole('button', { name: 'Generate' }));
    expect(await view.findByText('Lab CA is ready. Its key stays on the server.')).toBeInTheDocument();
    expect(await view.findByRole('list', { name: 'Certificate authorities' })).toHaveTextContent('Lab CA');
  });

  it('checks the lifetime before sending', async () => {
    const user = userEvent.setup();
    const store = emptyX509Store();
    const view = renderX509(<Authorities />, store);
    await user.click(view.getByRole('button', { name: GENERATE }));
    const form = view.getByRole('form', { name: GENERATE });
    await user.type(within(form).getByLabelText(NAME), 'Lab CA');
    await user.type(within(form).getByLabelText(COMMON_NAME), 'Lab');
    await user.clear(within(form).getByLabelText('Days valid'));
    await user.type(within(form).getByLabelText('Days valid'), '0');
    await user.click(within(form).getByRole('button', { name: 'Generate' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('It is valid for 1 to 7300 days.');
    expect(store.authorities).toHaveLength(0);
  });

  it('imports a CA from its certificate and key', async () => {
    const user = userEvent.setup();
    const store = emptyX509Store();
    const view = renderX509(<Authorities />, store);
    await user.click(view.getByRole('button', { name: 'Import a CA' }));
    const form = view.getByRole('form', { name: 'Import a CA' });
    await user.type(within(form).getByLabelText(NAME), 'Old CA');
    await user.click(within(form).getByLabelText('CA certificate (PEM)'));
    await user.paste(TEST_CERTIFICATE);
    await user.click(within(form).getByLabelText('CA private key (PEM)'));
    await user.paste(TEST_KEY);
    await user.click(within(form).getByRole('button', { name: 'Import' }));
    expect(await view.findByText('Old CA is ready. Its key stays on the server.')).toBeInTheDocument();
    expect(store.authorities.map((ca) => ca.name)).toEqual(['Old CA']);
  });

  it('shows the server’s refusal to anyone but ROOT', async () => {
    const user = userEvent.setup();
    const view = renderX509(<Authorities />, { ...x509Fixture(), root: false });
    await user.click(await view.findByRole('button', { name: GENERATE }));
    const form = view.getByRole('form', { name: GENERATE });
    await user.type(within(form).getByLabelText(NAME), 'Mine');
    await user.type(within(form).getByLabelText(COMMON_NAME), 'Mine');
    await user.click(within(form).getByRole('button', { name: 'Generate' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(FORBIDDEN_DETAIL);
  });
});
