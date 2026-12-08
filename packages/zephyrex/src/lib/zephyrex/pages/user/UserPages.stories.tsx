// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useAuthentication } from '@zephyrex/auth';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { withSignedIn } from '../../../../testing/storyRoot';
import { TestWrapper } from '../../../../testing/TestWrapper';
import type { ZephyrexClientExtension } from '../../types';
import { UserPages } from './UserPages';

/** An extension's auth page, showing the auth configuration it was handed. */
function PairingPage(): ReactElement {
  const { authPath } = useAuthentication();
  return <p>{`Pair this device: open ${authPath}/pair on a device you are signed in on.`}</p>;
}

const PAIRING: ZephyrexClientExtension = {
  name: 'auth_device_pairing',
  serverExtension: 'auth_device_pairing',
  authPages: [{ path: '/pair', component: PairingPage }],
  signInAlternatives: [{ label: 'Sign in with another device', path: '/pair' }],
};

const meta: Meta<typeof UserPages> = {
  title: 'zephyrex/pages/user/UserPages',
  component: UserPages,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <TestWrapper config={{ extensions: [PAIRING] }}>
        <Story />
      </TestWrapper>
    ),
  ],
  args: { slug: [], sections: null },
};
export default meta;

type Story = StoryObj<typeof UserPages>;

/** The welcome page with sign-up open: sign in or create an account, from the one email box. */
export const Welcome: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('Enter your email to sign in or create an account.'),
    ).toBeInTheDocument();
  },
};

/** Sign-up closed, with a waitlist page: sign in only, and a link to join the waitlist. */
export const SignupClosed: Story = {
  args: { signupOpen: false, waitlistPath: '/waitlist' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Enter your email to sign in.')).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: /Join the waitlist/ })).toHaveAttribute('href', '/waitlist');
  },
};

/** An extension's own auth page, mounted inside the router. */
export const ExtensionPage: Story = {
  args: { slug: ['pair'] },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/Pair this device: open \/user\/pair/)).toBeInTheDocument();
  },
};

/** The account page, signed in, with an extension's section after the built-in ones. */
export const Account: Story = {
  args: { slug: ['manage'], sections: <section aria-label='Downloads'>Download the desktop app.</section> },
  decorators: [withSignedIn],
  parameters: {
    msw: {
      handlers: [
        http.get('*/v1/user', () =>
          HttpResponse.json({ user: { id: 'u1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lovelace' } }),
        ),
        http.get('*/v1/team', () => HttpResponse.json({ teams: [] })),
        http.get('*/v1/user/password-policy', () =>
          HttpResponse.json({ min_length: 8, max_bytes: 72, require_letter: true, require_digit: true }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'Your account' })).toBeInTheDocument();
    await expect(await canvas.findByText('Download the desktop app.')).toBeInTheDocument();
  },
};
