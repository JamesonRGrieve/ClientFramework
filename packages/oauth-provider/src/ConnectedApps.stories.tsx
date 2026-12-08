// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { ConnectedApps } from './ConnectedApps';
import { type Grant, GRANTS_ENDPOINT } from './oauthProviderApi';

const listing = (grants: Grant[]) => ({
  msw: {
    handlers: [
      http.get(`*${GRANTS_ENDPOINT}`, () => HttpResponse.json({ oauth_grants: grants, pagination: { has_more: false } })),
    ],
  },
});

const meta: Meta<typeof ConnectedApps> = {
  title: 'oauth-provider/ConnectedApps',
  component: ConnectedApps,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof ConnectedApps>;

export const None: Story = { parameters: listing([]) };

export const TwoApps: Story = {
  parameters: listing([
    {
      id: 'g1',
      client_id: 'c1',
      client_name: 'Notes App',
      scopes: 'openid profile email',
      created_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'g2',
      client_id: 'c2',
      client_name: 'Backup Tool',
      scopes: 'openid offline_access files',
      created_at: '2026-12-01T00:00:00Z',
    },
  ]),
};
