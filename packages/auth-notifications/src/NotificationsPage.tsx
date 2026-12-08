// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import {
  type Notification as InboxNotification,
  shownTime,
  useMarkNotificationRead,
  useNotifications,
  writeProblem,
} from 'zephyrex';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { PageHeader } from 'zephyrex/ui/page-header';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { useAcknowledgeNotification } from './notificationsApi';

/** One notification: what it says, when, and the two things to do with it, read and acknowledged. */
function NotificationRow({ notification }: { notification: InboxNotification }): ReactElement {
  const markRead = useMarkNotificationRead();
  const acknowledge = useAcknowledgeNotification();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = (write: Promise<void>, fallback: string): void => {
    setBusy(true);
    void (async (): Promise<void> => {
      setProblem(await writeProblem(write, fallback));
      setBusy(false);
    })();
  };
  return (
    <li className='grid gap-2 py-3' aria-label={notification.title}>
      <div className='flex items-start gap-3'>
        <span
          aria-hidden='true'
          className={`mt-1.5 size-2 shrink-0 rounded-full ${notification.read ? 'bg-transparent' : 'bg-primary'}`}
        />
        <div className='grid min-w-0 flex-1 gap-1'>
          <p className={notification.read ? 'font-medium' : 'font-semibold'}>
            {notification.title}
            {!notification.read && <span className='sr-only'> (unread)</span>}
          </p>
          <p className='text-sm text-muted-foreground [overflow-wrap:anywhere]'>{notification.content}</p>
          <p className='text-xs text-muted-foreground'>
            {shownTime(notification.createdAt)}
            {notification.acknowledged && ' · Acknowledged'}
          </p>
        </div>
        <div className='flex shrink-0 flex-wrap justify-end gap-2'>
          {!notification.read && (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              disabled={busy}
              aria-label={`Mark ${notification.title} read`}
              onClick={() => run(markRead(notification), 'It could not be marked read.')}
            >
              Mark read
            </Button>
          )}
          {!notification.acknowledged && (
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={busy}
              aria-label={`Acknowledge ${notification.title}`}
              onClick={() => run(acknowledge(notification), 'It could not be acknowledged.')}
            >
              Acknowledge
            </Button>
          )}
        </div>
      </div>
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** The signed-in user's notification centre: everything delivered to them, newest first. */
export function NotificationsPage(): ReactElement {
  const inbox = useNotifications();
  const all = inbox.data ?? [];
  const unread = all.filter((notification) => !notification.read).length;
  return (
    <main className='mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-10'>
      <PageHeader
        title='Notifications'
        description='What has happened that concerns you. Acknowledge one to say you have dealt with it.'
        meta={inbox.data === undefined ? undefined : `${String(unread)} unread`}
      />
      {inbox.error !== undefined && (
        <LoadProblem what='your notifications' error={inbox.error} onRetry={async () => inbox.mutate()} />
      )}
      {inbox.error === undefined && all.length === 0 && (
        <ListStatus loading={inbox.data === undefined}>Nothing yet.</ListStatus>
      )}
      {all.length > 0 && (
        <ul aria-label='Notifications' className='divide-y'>
          {all.map((notification) => (
            <NotificationRow key={notification.id} notification={notification} />
          ))}
        </ul>
      )}
    </main>
  );
}
