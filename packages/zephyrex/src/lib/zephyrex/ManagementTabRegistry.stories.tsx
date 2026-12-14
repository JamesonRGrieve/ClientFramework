// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, type HttpHandler, HttpResponse } from 'msw';
import { type ComponentType, lazy, type ReactElement } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { withSignedIn, withZephyrexApi } from '../../testing/storyRoot';
import { setActiveTeam } from './cookies';
import { ADMIN_ROLE_ID } from './hooks';
import { ManagementSections, ManagementTabProvider } from './ManagementTabRegistry';
import type { ZephyrexClientExtension } from './types';

const ME = 'u-me';
const TEAM = 't-rota';

const Downloads = (): ReactElement => <p>Download the desktop app.</p>;
const Billing = (): ReactElement => <p>Plan: Team, renews 1 March.</p>;
/** A section that loads its code on demand, and never finishes here: its loading line shows. */
const NeverLoads = lazy(
  async (): Promise<{ default: ComponentType }> =>
    new Promise(() => {
      // Never settles, as a chunk on a dead connection.
    }),
);

const EXTENSIONS: ZephyrexClientExtension[] = [
  { name: 'sdk', managementTabs: [{ id: 'downloads', label: 'Downloads', component: Downloads, priority: 10 }] },
  // A second SDK extension shares the one download list: it appears once.
  { name: 'sdk-mobile', managementTabs: [{ id: 'downloads', label: 'Downloads', component: Downloads }] },
  {
    name: 'billing',
    serverExtension: 'ext_billing',
    managementTabs: [{ id: 'billing', label: 'Billing', component: Billing, requireRole: 'admin' }],
  },
  {
    name: 'reports',
    serverExtension: 'ext_reports',
    managementTabs: [{ id: 'reports', label: 'Reports', component: NeverLoads }],
  },
];

/** Ada, on the active team as `roleId`, on a server running `extensions`. */
const account = (roleId: string, extensions: string[]): HttpHandler[] => [
  http.get('*/v1/user', () => HttpResponse.json({ user: { id: ME, email: 'ada@example.com' } })),
  http.get(`*/v1/team/${TEAM}/user`, () =>
    HttpResponse.json({ user_teams: [{ user_id: ME, team_id: TEAM, role_id: roleId }] }),
  ),
  http.get('*/v1/extension', () =>
    HttpResponse.json({ extensions: extensions.map((name) => ({ id: name, name, description: null })) }),
  ),
];

function AccountSections(): ReactElement {
  return (
    <ManagementTabProvider extensions={EXTENSIONS}>
      <div className='grid gap-4'>
        <ManagementSections />
      </div>
    </ManagementTabProvider>
  );
}

const sections = (canvasElement: HTMLElement): string[] =>
  within(canvasElement)
    .queryAllByRole('region')
    .map((region) => region.getAttribute('aria-label') ?? '');

const meta: Meta<typeof AccountSections> = {
  title: 'zephyrex/ManagementTabRegistry',
  component: AccountSections,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => {
      setActiveTeam(TEAM);
      return <Story />;
    },
    withZephyrexApi,
    withSignedIn,
  ],
};
export default meta;

type Story = StoryObj<typeof AccountSections>;

/**
 * A member, on a server with billing and not reports: downloads once, not the admin-only billing, and
 * reports gone once the server's list is known (until then every registered section stays).
 */
export const Member: Story = {
  parameters: { msw: { handlers: account('r-member', ['ext_billing']) } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('Download the desktop app.')).toBeInTheDocument();
    await waitFor(async () => expect(sections(canvasElement)).toEqual(['Downloads']));
  },
};

/**
 * An admin sees billing too, after downloads (priority 10 first). The role can be read before the
 * server's extension list arrives, and until then reports stays, so the list is waited for, as in Member.
 */
export const Admin: Story = {
  parameters: { msw: { handlers: account(ADMIN_ROLE_ID, ['ext_billing']) } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/Plan: Team/)).toBeInTheDocument();
    await waitFor(async () => expect(sections(canvasElement)).toEqual(['Downloads', 'Billing']));
  },
};

/** A section whose code is still loading shows its own loading line. */
export const SectionLoading: Story = {
  parameters: { msw: { handlers: account('r-member', ['ext_reports']) } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('Loading Reports…')).toBeInTheDocument();
  },
};

/**
 * While the server's extensions load: every registered section stays, so nothing pops in, and an
 * admin's billing among them once the role is read; reports shows its own loading line.
 */
export const ExtensionsLoading: Story = {
  parameters: {
    msw: {
      handlers: [
        ...account(ADMIN_ROLE_ID, []).slice(0, 2),
        http.get('*/v1/extension', async () => {
          await delay('infinite');
          return HttpResponse.json({ extensions: [] });
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('Download the desktop app.')).toBeInTheDocument();
    await waitFor(async () => expect(sections(canvasElement)).toEqual(['Downloads', 'Billing', 'Reports']));
  },
};
