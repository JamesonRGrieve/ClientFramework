// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { gatheringsFixture, gatheringsHandlers, PEOPLE } from './gatherings.mocks';
import { GatheringView } from './GatheringView';

const meta: Meta<typeof GatheringView> = {
  title: 'gatherings/GatheringView',
  component: GatheringView,
  args: { id: 'g-picnic', people: PEOPLE },
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: gatheringsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof GatheringView>;

/** The host's side: guests, a full gathering with one in line, and another time proposed. */
export const Hosting: Story = {
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('list', { name: 'Guests' })).toHaveTextContent('On the waitlist');
  },
};

/** A guest's side: answering, and proposing another time. */
export const Invited: Story = { args: { id: 'g-dinner' } };

/** Called off, with two calendars that still show it. */
export const CalledOff: Story = {
  parameters: {
    msw: {
      handlers: gatheringsHandlers({
        ...gatheringsFixture(),
        gatherings: gatheringsFixture().gatherings.map((held) =>
          held.id === 'g-picnic' ? { ...held, cancelled_at: '2026-12-20T10:00:00Z', calendars_failed: 2 } : held,
        ),
      }),
    },
  },
};
