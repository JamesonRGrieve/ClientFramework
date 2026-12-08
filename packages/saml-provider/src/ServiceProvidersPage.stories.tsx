// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { emptySamlStore, samlFixture, samlHandlers } from './saml.mocks';
import { ServiceProvidersPage } from './ServiceProvidersPage';

const meta: Meta<typeof ServiceProvidersPage> = {
  title: 'saml-provider/ServiceProvidersPage',
  component: ServiceProvidersPage,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof ServiceProvidersPage>;

export const ThreeProviders: Story = { parameters: { msw: { handlers: samlHandlers(samlFixture()) } } };

export const None: Story = { parameters: { msw: { handlers: samlHandlers(emptySamlStore()) } } };

/** Signed in as anyone but ROOT: the server refuses the list. */
export const NotAdministrator: Story = {
  parameters: { msw: { handlers: samlHandlers({ ...samlFixture(), root: false }) } },
};
