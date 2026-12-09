// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { WorldView } from './WorldView';

const meta: Meta<typeof WorldView> = {
  title: 'external-vtt/WorldView',
  component: WorldView,
  tags: ['autodocs'],
  args: { status: 'live', revoked: false, children: <p>The harbour at dusk: three ships, one burning.</p> },
};
export default meta;

type Story = StoryObj<typeof WorldView>;

export const Live: Story = {};

export const Connecting: Story = { args: { status: 'connecting' } };

/** The server refused the stream; it is tried again after a wait. */
export const Retrying: Story = { args: { status: 'retrying' } };

/** The user is no longer a member of the campaign on the world. */
export const Revoked: Story = { args: { status: 'ended', revoked: true } };
