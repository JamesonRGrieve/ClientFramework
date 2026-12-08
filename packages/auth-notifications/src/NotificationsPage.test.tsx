// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withSession } from 'zephyrex/testing';
import { notificationsFixture } from './notifications.mocks';
import { NotificationsPage } from './NotificationsPage';
import { renderNotifications } from './testing.mocks';

describe('NotificationsPage', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('lists what was delivered, newest first, with how many are unread', async () => {
    const view = renderNotifications(<NotificationsPage />);
    const list = await view.findByRole('list', { name: 'Notifications' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual(['Invitation to Hearth', 'Backup finished', 'Password changed']);
    expect(view.getByText('1 unread')).toBeInTheDocument();
    expect(within(list).getByText('(unread)', { exact: false })).toBeInTheDocument();
    // Only what is still to do is offered.
    expect(view.getByRole('button', { name: 'Mark Invitation to Hearth read' })).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Mark Backup finished read' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Acknowledge Password changed' })).toBeNull();
  });

  it('marks one read and acknowledges another, each against the delivery as loaded', async () => {
    const store = notificationsFixture();
    const user = userEvent.setup();
    const view = renderNotifications(<NotificationsPage />, store);
    await user.click(await view.findByRole('button', { name: 'Mark Invitation to Hearth read' }));
    await vi.waitFor(() => {
      expect(store.deliveries.find((row) => row.id === 'd1')?.read).toBe(true);
    });
    expect(await view.findByText('0 unread')).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Acknowledge Backup finished' }));
    await vi.waitFor(() => {
      expect(store.deliveries.find((row) => row.id === 'd2')?.acknowledged).toBe(true);
    });
    await vi.waitFor(() => {
      expect(view.queryByRole('button', { name: 'Acknowledge Backup finished' })).toBeNull();
    });
  });

  it('says so when nothing has been delivered', async () => {
    const view = renderNotifications(<NotificationsPage />, { notifications: [], deliveries: [] });
    expect(await view.findByText('Nothing yet.')).toBeInTheDocument();
  });
});
