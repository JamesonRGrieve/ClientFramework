// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { ecommerceHandlers, storeFixture } from './ecommerce.mocks';
import { ReturnsPage } from './ReturnsPage';

const meta: Meta<typeof ReturnsPage> = {
  title: 'ecommerce/ReturnsPage',
  component: ReturnsPage,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen', msw: { handlers: ecommerceHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof ReturnsPage>;

export const OneReturn: Story = {};

// A return the server holds no reason for.
const unexplained = storeFixture();
export const NoReasonGiven: Story = {
  parameters: {
    msw: {
      handlers: ecommerceHandlers({
        ...unexplained,
        returns: unexplained.returns.map((storeReturn) => ({ ...storeReturn, reason: null })),
      }),
    },
  },
};
