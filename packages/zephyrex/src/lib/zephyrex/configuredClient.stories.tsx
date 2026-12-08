// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { ConfiguredClient, useConfiguredClient, useHasAccounts } from './configuredClient';

/** What a data hook below the provider reads: where the client asks, and whether a signed-out page may. */
function ClientView(): ReactElement {
  const client = useConfiguredClient();
  const accounts = useHasAccounts();
  return (
    <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm'>
      <dt>Asks</dt>
      <dd data-testid='asks'>{client.url('/v1/user')}</dd>
      <dt>Accounts</dt>
      <dd data-testid='accounts'>{accounts ? 'yes' : 'no'}</dd>
    </dl>
  );
}

function Configured({ baseUrl, accounts }: { baseUrl: string; accounts: boolean }): ReactElement {
  return (
    <ConfiguredClient baseUrl={baseUrl} accounts={accounts}>
      <ClientView />
    </ConfiguredClient>
  );
}

const meta: Meta<typeof Configured> = {
  title: 'zephyrex/ConfiguredClient',
  component: Configured,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof Configured>;

/** An app with accounts: the client asks its server, and a signed-out page waits for a session. */
export const WithAccounts: Story = {
  args: { baseUrl: 'https://api.example.test', accounts: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('asks')).toHaveTextContent('https://api.example.test/v1/user');
    await expect(canvas.getByTestId('accounts')).toHaveTextContent('yes');
  },
};

/** An app without accounts, where nobody signs in: a page may ask everything. */
export const WithoutAccounts: Story = {
  args: { baseUrl: 'https://api.example.test', accounts: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('accounts')).toHaveTextContent('no');
  },
};
