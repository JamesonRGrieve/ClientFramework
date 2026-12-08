// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory notification server for the package's tests and stories (never compiled into dist):
// the routes and shapes of the server's auth_notifications extension, each mark held to the
// delivery's version as the client sends it.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { notFound, refuseStale, versionStamp } from 'zephyrex/testing/msw';

interface NotificationRow {
  id: string;
  title: string;
  content: string;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
}

interface DeliveryRow {
  id: string;
  notification_id: string;
  read: boolean;
  acknowledged: boolean;
  created_at: string;
  updated_at: string | null;
}

/** When the fixture's rows were recorded: their version until a test or story changes one. */
export const FIXTURE_VERSION = '2026-12-01T09:00:00.000001';

const notification = (id: string, title: string, content: string, createdAt: string): NotificationRow => ({
  id,
  title,
  content,
  reference_type: null,
  reference_id: null,
  created_at: createdAt,
});

const delivery = (id: string, notificationId: string, read: boolean, acknowledged: boolean): DeliveryRow => ({
  id,
  notification_id: notificationId,
  read,
  acknowledged,
  created_at: FIXTURE_VERSION,
  updated_at: null,
});

/** Three notifications delivered: one new, one read, one read and acknowledged. */
export function notificationsFixture(): { notifications: NotificationRow[]; deliveries: DeliveryRow[] } {
  return {
    notifications: [
      notification('n1', 'Invitation to Hearth', 'Sam invited you to join the team Hearth.', '2026-12-06T18:00:00'),
      notification('n2', 'Backup finished', 'Last night’s backup finished without errors.', '2026-12-05T03:00:00'),
      notification('n3', 'Password changed', 'Your password was changed.', '2026-12-01T12:00:00'),
    ],
    deliveries: [delivery('d1', 'n1', false, false), delivery('d2', 'n2', true, false), delivery('d3', 'n3', true, true)],
  };
}

export type NotificationsStore = ReturnType<typeof notificationsFixture>;

/** The inbox routes over `store`: the deliveries, the notifications, and marking one read or acknowledged. */
export function notificationsHandlers(store: NotificationsStore = notificationsFixture()): RequestHandler[] {
  const mark = (flag: 'read' | 'acknowledged'): RequestHandler =>
    http.patch(`*/v1/user-notifications/:id/${flag === 'read' ? 'read' : 'acknowledge'}`, ({ params: { id }, request }) => {
      const index = store.deliveries.findIndex((row) => row.id === id);
      const current = store.deliveries.at(index);
      if (index < 0 || current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      const marked: DeliveryRow =
        flag === 'read'
          ? { ...current, read: true, updated_at: versionStamp() }
          : { ...current, acknowledged: true, updated_at: versionStamp() };
      store.deliveries.splice(index, 1, marked);
      return HttpResponse.json({ id: current.id, [flag]: true });
    });
  return [
    http.get('*/v1/user-notifications', () => HttpResponse.json({ user_notifications: store.deliveries })),
    http.get('*/v1/notifications', () => HttpResponse.json({ notifications: store.notifications })),
    mark('read'),
    mark('acknowledged'),
  ];
}
