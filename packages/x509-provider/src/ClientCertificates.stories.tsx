// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { ClientCertificates } from './ClientCertificates';
import { emptyX509Store, MAX_ISSUANCES_PER_DAY, x509Fixture, x509Handlers } from './x509.mocks';

const meta: Meta<typeof ClientCertificates> = {
  title: 'x509-provider/ClientCertificates',
  component: ClientCertificates,
  tags: ['autodocs'],
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof ClientCertificates>;

export const Listed: Story = { parameters: { msw: { handlers: x509Handlers(x509Fixture()) } } };

export const None: Story = { parameters: { msw: { handlers: x509Handlers(emptyX509Store()) } } };

/** The day's certificates are all issued: the server refuses another. */
export const DailyCapReached: Story = {
  parameters: { msw: { handlers: x509Handlers({ ...x509Fixture(), issuedToday: MAX_ISSUANCES_PER_DAY }) } },
};
