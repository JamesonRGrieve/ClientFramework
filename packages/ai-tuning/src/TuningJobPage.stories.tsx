// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { DONE_JOB_ID, RUNNING_JOB_ID, tuningFixture, tuningHandlers } from './tuning.mocks';
import { TuningJobPage } from './TuningJobPage';

const meta: Meta<typeof TuningJobPage> = {
  title: 'ai-tuning/TuningJobPage',
  component: TuningJobPage,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen', msw: { handlers: tuningHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof TuningJobPage>;

/** Training: events over more than one page, no checkpoints yet, and a cancel. */
export const Running: Story = { args: { params: { jobId: RUNNING_JOB_ID } } };

/** Done: the tuned model and two checkpoints. */
export const Finished: Story = { args: { params: { jobId: DONE_JOB_ID } } };

/** The provider refuses the account's key: the events and checkpoints say so. */
export const KeyRefused: Story = {
  args: { params: { jobId: RUNNING_JOB_ID } },
  parameters: { msw: { handlers: tuningHandlers({ ...tuningFixture(), mood: 'key-refused' }) } },
};

export const NotFound: Story = { args: { params: { jobId: 'gone' } } };
