// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { fn } from 'storybook/test';
import { SidebarProvider } from '../../../components/ui/sidebar';
import { withSignedIn, withZephyrexApi } from '../../../testing/storyRoot';
import { RecordSidebar } from './RecordSidebar';

const meta: Meta<typeof RecordSidebar> = {
  title: 'Zephyrex/RecordSidebar',
  component: RecordSidebar,
  parameters: {
    nextjs: { appDirectory: true },
    msw: {
      handlers: [
        http.get('*/v1/user', () => HttpResponse.json({ user: { id: 'u-me', email: 'ada@example.com' } })),
        http.get('*/v1/team', () =>
          HttpResponse.json({ teams: [{ id: 'team-ops', name: 'Operations', description: null }] }),
        ),
      ],
    },
  },
  decorators: [
    (Story) => (
      <SidebarProvider>
        <Story />
      </SidebarProvider>
    ),
    withSignedIn,
    withZephyrexApi,
  ],
  args: {
    noun: 'Agent',
    plural: 'agents',
    records: [
      { id: 'scribe', name: 'Scribe', team_id: null },
      { id: 'helper', name: 'Helper', team_id: null },
      { id: 'clerk', name: 'Clerk', team_id: 'team-ops' },
    ],
    error: undefined,
    onRetry: fn(async () => Promise.resolve()),
    currentId: 'scribe',
    hrefOf: (id: string) => `/agents/${id}`,
    actions: [
      { label: 'New agent', href: '/agents', kind: 'create' },
      { label: 'Rename or delete', href: '#details', kind: 'edit' },
      { label: 'All agents', href: '/agents', kind: 'list' },
    ],
  },
};
export default meta;

type Story = StoryObj<typeof RecordSidebar>;

export const OwnAgent: Story = {};

export const Loading: Story = { args: { records: undefined } };

export const CouldNotLoad: Story = { args: { records: undefined, error: new Error('Server unavailable') } };
