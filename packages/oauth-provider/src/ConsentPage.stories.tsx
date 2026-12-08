// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { ConsentPage } from './ConsentPage';
import { AUTHORIZE_REQUESTS_ENDPOINT, type PendingAuthorization } from './oauthProviderApi';

const HTTP_NOT_FOUND = 404;

const PENDING: PendingAuthorization = {
  request_id: 'r1',
  client_id: 'c1',
  client_name: 'Notes App',
  redirect_uri: 'https://notes.example.com/callback',
  scopes: ['openid', 'profile', 'email', 'offline_access'],
  granted_scopes: ['openid', 'profile'],
  prompt: [],
  max_age: null,
  expires_at: '2026-12-08T13:30:00Z',
};

const asking = (pending: PendingAuthorization | null) => ({
  msw: {
    handlers: [
      http.get(`*${AUTHORIZE_REQUESTS_ENDPOINT}/r1`, () =>
        pending === null
          ? HttpResponse.json({ detail: 'No pending authorization request' }, { status: HTTP_NOT_FOUND })
          : HttpResponse.json(pending),
      ),
    ],
  },
});

const meta: Meta<typeof ConsentPage> = {
  title: 'oauth-provider/ConsentPage',
  component: ConsentPage,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [withSignedIn, withZephyrexApi],
  args: { searchParams: { request_id: 'r1' } },
};
export default meta;

type Story = StoryObj<typeof ConsentPage>;

export const Asking: Story = { parameters: asking(PENDING) };

export const FreshSignInFirst: Story = { parameters: asking({ ...PENDING, prompt: ['login'] }) };

export const NoLongerOpen: Story = { parameters: asking(null) };
