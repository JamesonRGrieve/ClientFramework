// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { InvitationLink } from './InvitationLink';
import { INVITATION_ANSWER_ENDPOINT, INVITATION_COOKIE } from './useInvitationLink';

const HTTP_NOT_FOUND = 404;
const CODE = 'Kq7vX2mN8pR4tW6yZ1bC3dF5';
const TEAM_COOKIE = 'team';

/** The cookies the auth middleware sets from an invite link to Alpha; with no code, cleared. */
const arrived = (code: string): Array<() => Promise<Record<string, never>>> => [
  async (): Promise<Record<string, never>> => {
    const lifetime = code === '' ? '; Max-Age=0' : '';
    document.cookie = `${INVITATION_COOKIE}=${code}; path=/${lifetime}`;
    document.cookie = `${TEAM_COOKIE}=Alpha; path=/${lifetime}`;
    return Promise.resolve({});
  },
];

const answering = (response: () => Response) => ({
  msw: { handlers: [http.post(`*${INVITATION_ANSWER_ENDPOINT}`, response)] },
});

const meta: Meta<typeof InvitationLink> = {
  title: 'auth-invitations/InvitationLink',
  component: InvitationLink,
  tags: ['autodocs'],
  args: { onSettled: async () => Promise.resolve() },
  parameters: { nextjs: { appDirectory: true }, layout: 'padded' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof InvitationLink>;

/** Followed from an invite link: accepting joins Alpha as a member. */
export const Followed: Story = {
  loaders: arrived(CODE),
  parameters: answering(() =>
    HttpResponse.json({ invitation: { id: 'inv-1' }, team: { id: 'team-alpha', name: 'Alpha' }, role: { name: 'Member' } }),
  ),
};

/** The link's code has expired or was already used. */
export const Spent: Story = {
  loaders: arrived(CODE),
  parameters: answering(() => HttpResponse.json({ detail: 'Invitation not found' }, { status: HTTP_NOT_FOUND })),
};

/** Someone who came without a link sees nothing. */
export const NoLink: Story = { loaders: arrived('') };
