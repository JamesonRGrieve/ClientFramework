// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { STORY_CONFIG, withSignedIn, withSignedOut } from '../../testing/storyRoot';
import { NotificationBell } from './components/NotificationBell';
import { useUser } from './hooks';
import type { ZephyrexConfig } from './types';
import { ZephyrexApp } from './ZephyrexApp';

const CONFIG: ZephyrexConfig = { ...STORY_CONFIG, app: { name: 'Rota' } };
const USER = '*/v1/user';

/** A page under the app: who is signed in, as the account menu would say it, and the bell. */
function Account(): ReactElement {
  const { data: user, error, isLoading } = useUser();
  let status = 'Not signed in.';
  if (isLoading) {
    status = 'Loading your account…';
  } else if (error !== undefined) {
    status = `Your account could not be loaded: ${error.message}`;
  } else if (user !== undefined) {
    status = `Signed in as ${user.display_name ?? user.email}.`;
  }
  return (
    <main className='flex items-center justify-between gap-4 p-4'>
      <p data-testid='account'>{status}</p>
      <NotificationBell />
    </main>
  );
}

const meta: Meta<typeof ZephyrexApp> = {
  title: 'zephyrex/ZephyrexApp',
  component: ZephyrexApp,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  args: { config: CONFIG, children: <Account /> },
};
export default meta;

type Story = StoryObj<typeof ZephyrexApp>;

const account = (canvasElement: HTMLElement): HTMLElement => within(canvasElement).getByTestId('account');

/** No session: nothing is asked, and the page says so. */
export const SignedOut: Story = {
  decorators: [withSignedOut],
  play: async ({ canvasElement }) => {
    await expect(account(canvasElement)).toHaveTextContent('Not signed in.');
  },
};

/** Signed in, the account still on its way. */
export const Loading: Story = {
  decorators: [withSignedIn],
  parameters: {
    msw: {
      handlers: [
        http.get(USER, async () => {
          await delay('infinite');
          return HttpResponse.json({});
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(account(canvasElement)).toHaveTextContent('Loading your account…');
  },
};

/** Signed in, with an account and two unread notifications. */
export const Filled: Story = {
  decorators: [withSignedIn],
  parameters: {
    msw: {
      handlers: [
        http.get(USER, () =>
          HttpResponse.json({ user: { id: 'u1', email: 'ada@example.com', display_name: 'Ada Lovelace' } }),
        ),
        http.get('*/v1/user-notifications', () =>
          HttpResponse.json({
            user_notifications: ['n1', 'n2'].map((id) => ({
              id: `d-${id}`,
              notification_id: id,
              read: false,
              acknowledged: false,
            })),
          }),
        ),
        http.get('*/v1/notifications', () =>
          HttpResponse.json({
            notifications: ['n1', 'n2'].map((id) => ({
              id,
              title: 'Shift swap',
              content: 'Someone asked to swap.',
              created_at: '2026-12-01T09:00:00Z',
            })),
          }),
        ),
        http.get('*/v1/extension', () => HttpResponse.json({ extensions: [] })),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Signed in as Ada Lovelace.')).toBeInTheDocument();
    await expect(await canvas.findByRole('button', { name: 'Notifications (2 unread)' })).toBeInTheDocument();
  },
};

/** The server fails the account: the page says so, with the reason. */
export const ServerError: Story = {
  decorators: [withSignedIn],
  parameters: {
    msw: { handlers: [http.get(USER, () => HttpResponse.json({ detail: 'Database unavailable' }, { status: 500 }))] },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/could not be loaded/)).toBeInTheDocument();
  },
};

/** The 429s the rate-limited story has answered since it loaded. */
const limited = { count: 0 };
/** The tries the client makes on a 429 before it gives up: the first and its 3 retries. */
const CLIENT_TRIES = 4;

/**
 * Rate limited: the client retries at once (Retry-After 0), gives up on the last answer's 30 s,
 * and the app-wide banner counts that down.
 */
export const RateLimited: Story = {
  decorators: [withSignedIn],
  loaders: [
    async (): Promise<Record<string, never>> => {
      limited.count = 0;
      return Promise.resolve({});
    },
  ],
  parameters: {
    msw: {
      handlers: [
        http.get(USER, () => {
          limited.count += 1;
          const retryAfter = limited.count < CLIENT_TRIES ? '0' : '30';
          return HttpResponse.json({ detail: 'Slow down' }, { status: 429, headers: { 'Retry-After': retryAfter } });
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/Too many requests/)).toBeInTheDocument();
  },
};

/**
 * The server's extension list fails: the page still loads, and one banner at the foot of the window
 * says the app couldn't learn which features this server runs, with the reason and a way to try again.
 */
export const ExtensionsFailed: Story = {
  decorators: [withSignedIn],
  parameters: {
    msw: {
      handlers: [
        http.get(USER, () =>
          HttpResponse.json({ user: { id: 'u1', email: 'ada@example.com', display_name: 'Ada Lovelace' } }),
        ),
        http.get('*/v1/notifications', () => HttpResponse.json({ notifications: [] })),
        http.get('*/v1/extension', () => HttpResponse.json({ detail: 'Bad gateway' }, { status: 502 })),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Signed in as Ada Lovelace.')).toBeInTheDocument();
    const banner = await canvas.findByText('The list of features this server runs could not be loaded.', undefined, {
      timeout: 10_000,
    });
    await expect(banner).toBeInTheDocument();
    await expect(canvas.getAllByText('The list of features this server runs could not be loaded.')).toHaveLength(1);
    await expect(canvas.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  },
};
