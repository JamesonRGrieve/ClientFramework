// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { emptyGatheringsStore, gatheringsHandlers, PEOPLE } from './gatherings.mocks';
import { GatheringsPage } from './GatheringsPage';

const meta: Meta<typeof GatheringsPage> = {
  title: 'gatherings/GatheringsPage',
  component: GatheringsPage,
  args: { people: PEOPLE },
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: gatheringsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof GatheringsPage>;

/** A picnic the user hosts and a dinner they are invited to. */
export const InUse: Story = {
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('list', { name: 'Your gatherings' })).toHaveTextContent(
      'Picnic in the park',
    );
  },
};

/** Nothing yet. */
export const Empty: Story = { parameters: { msw: { handlers: gatheringsHandlers(emptyGatheringsStore()) } } };
