// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotifications } from 'zephyrex';
import { withSession } from 'zephyrex/testing';
import { renderNotifications } from './testing.mocks';

function InboxCount(): string {
  const { data } = useNotifications();
  return data === undefined ? 'loading' : `${String(data.length)} notifications`;
}

describe('renderNotifications', () => {
  let signOut: () => void = () => undefined;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the inbox routes from the fixture', async () => {
    const view = renderNotifications(<InboxCount />);
    expect(await view.findByText('3 notifications')).toBeInTheDocument();
  });

  it('answers from the store it is given', async () => {
    const view = renderNotifications(<InboxCount />, { notifications: [], deliveries: [] });
    expect(await view.findByText('0 notifications')).toBeInTheDocument();
  });
});
