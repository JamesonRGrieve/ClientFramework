// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { SecretOnce } from './SecretOnce';

const meta: Meta<typeof SecretOnce> = {
  title: 'oauth-provider/SecretOnce',
  component: SecretOnce,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { clientId: 'zxc_notes', onDone: fn() },
};
export default meta;

type Story = StoryObj<typeof SecretOnce>;

export const Confidential: Story = { args: { secret: 'zxs_4f9c2a7d1e8b6035' } };

export const PublicClient: Story = { args: { secret: null } };
