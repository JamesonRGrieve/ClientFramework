// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { LiveWorld } from './LiveWorld';

const meta: Meta<typeof LiveWorld> = {
  title: 'external-vtt/LiveWorld',
  component: LiveWorld,
  tags: ['autodocs'],
  args: { worldId: 'solenne', children: <p>The harbour at dusk: three ships, one burning.</p> },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof LiveWorld>;

/** Following the world: no server answers the stream here, so it stays connecting (WorldView shows each state). */
export const Following: Story = {};
