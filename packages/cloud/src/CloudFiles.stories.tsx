// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { cloudFixture, cloudHandlers } from './cloud.mocks';
import { CloudFiles } from './CloudFiles';

const meta: Meta<typeof CloudFiles> = {
  title: 'cloud/CloudFiles',
  component: CloudFiles,
  tags: ['autodocs'],
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof CloudFiles>;

export const Browsing: Story = { parameters: { msw: { handlers: cloudHandlers(cloudFixture()) } } };

/** The user never signed in with Google. */
export const NotConnected: Story = {
  parameters: { msw: { handlers: cloudHandlers({ ...cloudFixture(), link: 'never' }) } },
};
