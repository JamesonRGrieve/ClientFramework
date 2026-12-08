// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { expect, within } from 'storybook/test';
import { NavUser } from './NavUser';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ZephyrexProvider } from '@/lib/zephyrex/ZephyrexProvider';
import { withSignedIn, withSignedOut } from '@/testing/storyRoot';

const meta: Meta<typeof NavUser> = {
  title: 'AppWrapper/NavUser',
  component: NavUser,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <ZephyrexProvider config={{ server: { baseUrl: 'http://localhost:1996' }, app: { name: 'Storybook' } }}>
        <SidebarProvider>
          <Story />
        </SidebarProvider>
      </ZephyrexProvider>
    ),
  ],
};
export default meta;

type Story = StoryObj<typeof NavUser>;

/** With no API to answer, the footer offers to sign in. */
export const SignedOut: Story = { decorators: [withSignedOut] };

/**
 * Signed in, but the server fails the account: the footer says so and tries again in place. It never
 * offers "Sign in" to someone who already is.
 */
export const AccountProblem: Story = {
  decorators: [withSignedIn],
  parameters: {
    msw: { handlers: [http.get('*/v1/user', () => HttpResponse.json({ detail: 'Database unavailable' }, { status: 500 }))] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = await canvas.findByRole('button', { name: /Couldn’t load your account/ }, { timeout: 10_000 });
    await expect(canvas.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    await expect(retry).toHaveTextContent('Try again');
  },
};
