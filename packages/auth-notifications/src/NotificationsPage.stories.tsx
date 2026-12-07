// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { notificationsHandlers } from './notifications.mocks';
import { NotificationsPage } from './NotificationsPage';

const meta: Meta<typeof NotificationsPage> = {
  title: 'auth-notifications/NotificationsPage',
  component: NotificationsPage,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen', msw: { handlers: notificationsHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof NotificationsPage>;

export const ThreeDelivered: Story = {};

export const NothingYet: Story = {
  parameters: { msw: { handlers: notificationsHandlers({ notifications: [], deliveries: [] }) } },
};
