// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { entitlementsFixture, entitlementsHandlers } from './entitlements.mocks';
import { PlanSeats } from './PlanSeats';

const meta: Meta<typeof PlanSeats> = {
  title: 'entitlements/PlanSeats',
  component: PlanSeats,
  parameters: { nextjs: { appDirectory: true }, msw: { handlers: entitlementsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof PlanSeats>;

export const TeamPlan: Story = {};

export const SharedSeat: Story = {
  parameters: {
    msw: {
      handlers: entitlementsHandlers({
        ...entitlementsFixture(),
        entitlement: { ...entitlementsFixture().entitlement, via_seat_from: 'user-owner' },
      }),
    },
  },
};
