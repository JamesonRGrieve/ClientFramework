// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { clientsFixture, clientsHandlers, emptyClientsStore } from './clients.mocks';
import { OauthApps } from './OauthApps';

const meta: Meta<typeof OauthApps> = {
  title: 'oauth-provider/OauthApps',
  component: OauthApps,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof OauthApps>;

export const TwoApps: Story = { parameters: { msw: { handlers: clientsHandlers(clientsFixture()) } } };

export const None: Story = { parameters: { msw: { handlers: clientsHandlers(emptyClientsStore()) } } };
