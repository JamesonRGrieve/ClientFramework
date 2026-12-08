// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { ServerPage } from '../../../../testing/storyRoot';
import { TestWrapper } from '../../../../testing/TestWrapper';
import { UserPage } from './UserPage';

/** The /user route as Next renders it: the async server page, given its slug. */
function UserRoute({ slug }: { slug: string[] }): ReactElement {
  return <ServerPage page={async () => UserPage({ params: Promise.resolve({ slug }) })} />;
}

const meta: Meta<typeof UserRoute> = {
  title: 'zephyrex/pages/user/UserPage',
  component: UserRoute,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <TestWrapper>
        <Story />
      </TestWrapper>
    ),
  ],
};
export default meta;

type Story = StoryObj<typeof UserRoute>;

/** /user: the welcome page, sign-up open where REGISTRATION_MODE is unset. */
export const Welcome: Story = {
  args: { slug: [] },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('Enter your email to sign in or create an account.'),
    ).toBeInTheDocument();
  },
};

/** /user/register: the sign-up page under its own heading. */
export const Register: Story = {
  args: { slug: ['register'] },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  },
};
