// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, gatheringsHandlers, guestOf, ME, seenBy } from './gatherings.mocks';
import { GuestPanel } from './GuestPanel';

const held = gatheringsFixture().gatherings;
const dinner = seenBy(rowOf(held, 'g-dinner'), ME);
const cy = seenBy(rowOf(held, 'g-picnic'), 'u-cy');

const meta: Meta<typeof GuestPanel> = {
  title: 'gatherings/GuestPanel',
  component: GuestPanel,
  args: { gathering: dinner, you: guestOf(rowOf(held, 'g-dinner'), ME), closed: false, onChanged: fn() },
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: gatheringsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof GuestPanel>;

/** Invited, not yet answered. */
export const NotAnswered: Story = {};

/** Said yes, but the places are taken: first in line. */
export const InLine: Story = { args: { gathering: cy, you: guestOf(rowOf(held, 'g-picnic'), 'u-cy') } };

/** Over or called off: only where they stood. */
export const Closed: Story = { args: { closed: true } };
