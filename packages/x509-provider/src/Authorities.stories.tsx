// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { Authorities } from './Authorities';
import { emptyX509Store, x509Fixture, x509Handlers } from './x509.mocks';

const meta: Meta<typeof Authorities> = {
  title: 'x509-provider/Authorities',
  component: Authorities,
  tags: ['autodocs'],
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof Authorities>;

export const Listed: Story = { parameters: { msw: { handlers: x509Handlers(x509Fixture()) } } };

export const None: Story = { parameters: { msw: { handlers: x509Handlers(emptyX509Store()) } } };

/** Signed in as anyone but ROOT: the server refuses a new CA. */
export const NotAdministrator: Story = {
  parameters: { msw: { handlers: x509Handlers({ ...x509Fixture(), root: false }) } },
};
