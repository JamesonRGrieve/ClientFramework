// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { cloudFixture, cloudHandlers } from './cloud.mocks';
import { CloudFilePicker } from './CloudFilePicker';

const HTTP_BAD_GATEWAY = 502;

const meta: Meta<typeof CloudFilePicker> = {
  title: 'cloud/CloudFilePicker',
  component: CloudFilePicker,
  tags: ['autodocs'],
  args: { onPick: () => undefined },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof CloudFilePicker>;

export const Listed: Story = { parameters: { msw: { handlers: cloudHandlers(cloudFixture()) } } };

export const Empty: Story = { parameters: { msw: { handlers: cloudHandlers({ ...cloudFixture(), files: [] }) } } };

/** The user never signed in with Google: connect Drive first. */
export const NotConnected: Story = {
  parameters: { msw: { handlers: cloudHandlers({ ...cloudFixture(), link: 'never' }) } },
};

/** The user's Google sign-in did not grant reading Drive: sign in again. */
export const SignInAgain: Story = {
  parameters: { msw: { handlers: cloudHandlers({ ...cloudFixture(), link: 'no-scope' }) } },
};

/** Drive is not answering. */
export const DriveDown: Story = {
  parameters: { msw: { handlers: cloudHandlers({ ...cloudFixture(), outage: HTTP_BAD_GATEWAY }) } },
};
