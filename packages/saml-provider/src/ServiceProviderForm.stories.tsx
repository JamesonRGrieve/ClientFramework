// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { PAYROLL_ID, providerOf, samlFixture } from './saml.mocks';
import { EMPTY_FIELDS, fieldsOf } from './samlProviderApi';
import { ServiceProviderForm } from './ServiceProviderForm';

const meta: Meta<typeof ServiceProviderForm> = {
  title: 'saml-provider/ServiceProviderForm',
  component: ServiceProviderForm,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { onSave: fn(async () => Promise.resolve(null)), onCancel: fn() },
};
export default meta;

type Story = StoryObj<typeof ServiceProviderForm>;

export const NewProvider: Story = {
  args: { initial: EMPTY_FIELDS, label: 'Register a service provider', submitLabel: 'Register' },
};

/** A registered SP with signed requests, its certificate and three released fields. */
export const Editing: Story = {
  args: { initial: fieldsOf(providerOf(samlFixture(), PAYROLL_ID)), label: 'Edit Payroll', submitLabel: 'Save' },
};
