// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { STORY_CONFIG } from '../../../../testing/storyRoot';
import type { ZephyrexConfig } from '../../types';
import { ZephyrexProvider } from '../../ZephyrexProvider';
import { UserLayout } from './UserLayout';
import { SidebarProvider } from '@/components/ui/sidebar';

const Logo = (): ReactElement => (
  <svg viewBox='0 0 32 32' className='size-8'>
    <circle cx='16' cy='16' r='14' fill='currentColor' />
  </svg>
);

const SIGN_IN = '/user/login';

const route = (pathname: string) => ({ nextjs: { appDirectory: true, navigation: { pathname } }, layout: 'fullscreen' });

const under = (config: ZephyrexConfig) => [
  (Story: () => ReactElement) => (
    <ZephyrexProvider config={config}>
      <SidebarProvider>
        <Story />
      </SidebarProvider>
    </ZephyrexProvider>
  ),
];

const meta: Meta<typeof UserLayout> = {
  title: 'zephyrex/pages/user/UserLayout',
  component: UserLayout,
  decorators: under(STORY_CONFIG),
};
export default meta;

type Story = StoryObj<typeof UserLayout>;

const card = <section className='w-full max-w-sm rounded-lg border p-6'>Sign in to continue.</section>;

/** Sign-in: a centred card under the app's name. */
export const SignIn: Story = {
  args: { children: card },
  parameters: route(SIGN_IN),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Storybook' })).toHaveAttribute('href', '/');
    await expect(canvas.getByText('Sign in to continue.')).toBeInTheDocument();
  },
};

/** The brand's own spelling and logo beside it, where the app sets them. */
export const Branded: Story = {
  args: { children: card },
  parameters: route(SIGN_IN),
  decorators: under({ ...STORY_CONFIG, app: { name: 'Cule', brandName: 'cule', logo: Logo } }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'cule' })).toBeInTheDocument();
  },
};

/** The account page: the app shell, and no header of the layout's own. */
export const AccountPage: Story = {
  args: { children: <h1 className='p-4 text-2xl font-semibold'>Your account</h1> },
  parameters: route('/user/manage'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: 'Storybook' })).not.toBeInTheDocument();
  },
};

/** A long app name in the header wraps on a narrow screen. */
export const LongName: Story = {
  args: { children: card },
  parameters: { ...route(SIGN_IN), viewport: { defaultViewport: 'mobile1' } },
  decorators: under({ ...STORY_CONFIG, app: { name: 'Northern Region Shift Planning and Cover Requests' } }),
  play: async ({ canvasElement }) => {
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    await expect(within(canvasElement).getByRole('link')).toBeInTheDocument();
  },
};
