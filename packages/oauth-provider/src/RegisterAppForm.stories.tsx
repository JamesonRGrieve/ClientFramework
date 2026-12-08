// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { clientsFixture, clientsHandlers } from './clients.mocks';
import { RegisterAppForm } from './RegisterAppForm';

const meta: Meta<typeof RegisterAppForm> = {
  title: 'oauth-provider/RegisterAppForm',
  component: RegisterAppForm,
  tags: ['autodocs'],
  parameters: { layout: 'padded', msw: { handlers: clientsHandlers(clientsFixture()) } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { onRegistered: fn() },
};
export default meta;

type Story = StoryObj<typeof RegisterAppForm>;

export const Empty: Story = {};
