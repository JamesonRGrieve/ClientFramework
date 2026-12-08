// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { SubmitJobForm } from './SubmitJobForm';
import { tuningHandlers } from './tuning.mocks';

const meta: Meta<typeof SubmitJobForm> = {
  title: 'ai-tuning/SubmitJobForm',
  component: SubmitJobForm,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded', msw: { handlers: tuningHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof SubmitJobForm>;

export const TwoAccounts: Story = {};

/** No fine-tuning provider instance yet: the form says what to add first. */
export const NoAccount: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get('*/v1/provider/instance', () => HttpResponse.json({ provider_instances: [] })),
        ...tuningHandlers(),
      ],
    },
  },
};
