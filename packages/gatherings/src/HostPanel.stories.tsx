// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, gatheringsHandlers, PEOPLE } from './gatherings.mocks';
import { HostPanel } from './HostPanel';

const picnic = rowOf(gatheringsFixture().gatherings, 'g-picnic');

const meta: Meta<typeof HostPanel> = {
  title: 'gatherings/HostPanel',
  component: HostPanel,
  args: { gathering: picnic, people: PEOPLE, closed: false, onChanged: fn() },
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: gatheringsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof HostPanel>;

/** Full, with one in line and another time proposed. */
export const Full: Story = {};

/** No one invited yet. */
export const NoGuests: Story = { args: { gathering: { ...picnic, guests: [], proposals: [] } } };
