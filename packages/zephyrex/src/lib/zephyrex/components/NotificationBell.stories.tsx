// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, type HttpHandler, HttpResponse } from 'msw';
import { expect, within } from 'storybook/test';
import { withSignedIn, withSignedOut, withZephyrexApi } from '../../../testing/storyRoot';
import { NotificationBell } from './NotificationBell';

const DELIVERIES = '*/v1/user-notifications';
const CREATED = '2026-12-01T09:00:00Z';
const MANY = 12;

/** The signed-in user's inbox: `total` notifications, the first `unread` of them unread. */
const inbox = (total: number, unread: number): HttpHandler[] => {
  const ids = Array.from({ length: total }, (_, index) => `n${String(index + 1)}`);
  return [
    http.get(DELIVERIES, () =>
      HttpResponse.json({
        user_notifications: ids.map((id, index) => ({
          id: `d-${id}`,
          notification_id: id,
          read: index >= unread,
          acknowledged: false,
          created_at: CREATED,
          updated_at: null,
        })),
      }),
    ),
    http.get('*/v1/notifications', () =>
      HttpResponse.json({
        notifications: ids.map((id, index) => ({
          id,
          title: `Shift swap ${String(index + 1)}`,
          content: 'Someone asked to swap a shift with you.',
          reference_type: null,
          reference_id: null,
          created_at: CREATED,
        })),
      }),
    ),
  ];
};

const bell =
  (name: string | RegExp) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(await within(canvasElement).findByRole('button', { name })).toBeInTheDocument();
  };

const meta: Meta<typeof NotificationBell> = {
  title: 'zephyrex/NotificationBell',
  component: NotificationBell,
  parameters: { layout: 'centered' },
  decorators: [withZephyrexApi, withSignedIn],
};
export default meta;

type Story = StoryObj<typeof NotificationBell>;

/** Three unread of five: the badge counts them, and the label says so. */
export const SomeUnread: Story = {
  parameters: { msw: { handlers: inbox(5, 3) } },
  play: bell('Notifications (3 unread)'),
};

/** More than nine unread: the badge reads 9+, the label the real count. */
export const ManyUnread: Story = {
  parameters: { msw: { handlers: inbox(MANY, MANY) } },
  play: async (context) => {
    await bell(`Notifications (${String(MANY)} unread)`)(context);
    await expect(within(context.canvasElement).getByText('9+')).toBeInTheDocument();
  },
};

/** All read: the bell with no badge. */
export const AllRead: Story = {
  parameters: { msw: { handlers: inbox(4, 0) } },
  play: bell(/^Notifications$/),
};

/** Still loading the inbox: no badge yet, rather than a guess. */
export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(DELIVERIES, async () => {
          await delay('infinite');
          return HttpResponse.json({});
        }),
      ],
    },
  },
  play: bell(/^Notifications$/),
};

/** The inbox could not be read: the bell stays, with no badge. */
export const Unreadable: Story = {
  parameters: {
    msw: {
      handlers: [http.get(DELIVERIES, () => HttpResponse.json({ detail: 'down' }, { status: 503 })), ...inbox(0, 0)],
    },
  },
  play: bell(/^Notifications$/),
};

/** Signed out: nothing is asked, and the bell shows no badge. */
export const SignedOut: Story = {
  decorators: [withSignedOut],
  parameters: { msw: { handlers: inbox(3, 3) } },
  play: bell(/^Notifications$/),
};
