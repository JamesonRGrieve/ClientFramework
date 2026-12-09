// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { clientsFixture, clientsHandlers } from './clients.mocks';
import { SigningKeys } from './SigningKeys';

const meta: Meta<typeof SigningKeys> = {
  title: 'oauth-provider/SigningKeys',
  component: SigningKeys,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof SigningKeys>;

/** As the operator: a rotation lists the published keys. */
export const Operator: Story = {
  parameters: { msw: { handlers: clientsHandlers({ ...clientsFixture(), root: true }) } },
};

/** As anyone else: the server refuses the rotation. */
export const NotOperator: Story = { parameters: { msw: { handlers: clientsHandlers(clientsFixture()) } } };
