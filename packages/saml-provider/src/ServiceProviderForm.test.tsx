// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PAYROLL_ID, providerOf, samlFixture } from './saml.mocks';
import { EMPTY_FIELDS, fieldsOf } from './samlProviderApi';
import { ServiceProviderForm } from './ServiceProviderForm';

const SAVE = { name: 'Save' };

describe('ServiceProviderForm', () => {
  it('sends the registration as typed, trimmed, ACS URLs one a line and the fields to release', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(null);
    const view = render(<ServiceProviderForm initial={EMPTY_FIELDS} label='New' submitLabel='Save' onSave={onSave} />);
    await user.type(view.getByLabelText('Name'), ' Board ');
    await user.type(view.getByLabelText('Entity ID'), 'https://board.example.com/saml');
    await user.type(view.getByLabelText('ACS URLs (one a line)'), 'https://board.example.com/acs{Enter}{Enter}');
    await user.click(view.getByRole('checkbox', { name: 'Email address (mail)' }));
    await user.selectOptions(view.getByLabelText('Name the user by'), 'email');
    await user.click(view.getByRole('button', SAVE));
    expect(onSave).toHaveBeenCalledWith({
      ...EMPTY_FIELDS,
      name: 'Board',
      entity_id: 'https://board.example.com/saml',
      acs_urls: ['https://board.example.com/acs'],
      name_id_format: 'email',
      released_attributes: ['email'],
    });
  });

  it('says what is wrong before it sends anything', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const view = render(<ServiceProviderForm initial={EMPTY_FIELDS} label='New' submitLabel='Save' onSave={onSave} />);
    await user.type(view.getByLabelText('Name'), 'Board');
    await user.type(view.getByLabelText('Entity ID'), 'https://board.example.com/saml');
    await user.type(view.getByLabelText('ACS URLs (one a line)'), 'http://board.example.com/acs');
    await user.click(view.getByRole('button', SAVE));
    expect(view.getByRole('alert')).toHaveTextContent('must use https');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('starts from a registered SP, and shows why its save was refused', async () => {
    const user = userEvent.setup();
    const payroll = providerOf(samlFixture(), PAYROLL_ID);
    const onSave = vi.fn().mockResolvedValue('certificate: not a PEM certificate');
    const onCancel = vi.fn();
    const view = render(
      <ServiceProviderForm
        initial={fieldsOf(payroll)}
        label='Edit'
        submitLabel='Save'
        onSave={onSave}
        onCancel={onCancel}
      />,
    );
    expect(view.getByLabelText('Name')).toHaveValue('Payroll');
    expect(view.getByRole('checkbox', { name: 'Refuse unsigned requests' })).toBeChecked();
    await user.click(view.getByRole('button', SAVE));
    expect(await view.findByRole('alert')).toHaveTextContent('certificate: not a PEM certificate');
    await user.click(view.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
