// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { emptyTuningStore, tuningHandlers } from './tuning.mocks';
import { TuningJobsPage } from './TuningJobsPage';

const meta: Meta<typeof TuningJobsPage> = {
  title: 'ai-tuning/TuningJobsPage',
  component: TuningJobsPage,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen', msw: { handlers: tuningHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof TuningJobsPage>;

export const TwoJobs: Story = {};

export const NoJobs: Story = {
  parameters: { msw: { handlers: tuningHandlers(emptyTuningStore()) } },
};
