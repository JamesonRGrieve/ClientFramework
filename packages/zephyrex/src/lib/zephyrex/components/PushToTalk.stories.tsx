// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { PushToTalk } from './PushToTalk';

const meta: Meta<typeof PushToTalk> = {
  title: 'zephyrex/PushToTalk',
  component: PushToTalk,
  parameters: { layout: 'centered' },
  args: {
    transcribe: async () => Promise.resolve('I led the migration to the new billing system.'),
    onText: fn(),
  },
};
export default meta;

type Story = StoryObj<typeof PushToTalk>;

/** Hold to record (a browser that can't record shows nothing). */
export const Ready: Story = {};

/** The browser's own format instead of WAV. */
export const RecordedFormat: Story = { args: { format: 'recorded', label: 'Hold to answer' } };

/** Turned off while the answer is being sent. */
export const Disabled: Story = { args: { disabled: true } };
