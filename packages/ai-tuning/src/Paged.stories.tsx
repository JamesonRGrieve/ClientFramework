// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { Paged } from './Paged';
import { DONE_JOB_ID, RUNNING_JOB_ID, tuningHandlers } from './tuning.mocks';
import { jobEvents } from './tuningApi';

/** A job's events, a page at a time. */
function Events({ jobId }: { jobId: string }): React.JSX.Element | null {
  return (
    <Paged
      source={jobEvents(jobId)}
      cursorOf={(event) => event.id}
      render={(event) => event.message}
      label='Events'
      what='the events'
      empty='The provider has reported nothing yet.'
    />
  );
}

const meta: Meta<typeof Events> = {
  title: 'ai-tuning/Paged',
  component: Events,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: tuningHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof Events>;

/** More than a page: "Show more" reads the next. */
export const SeveralPages: Story = { args: { jobId: RUNNING_JOB_ID } };

export const OnePage: Story = { args: { jobId: DONE_JOB_ID } };
