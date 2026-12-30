// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { withSignedIn, withZephyrexApi } from '../../../../testing/storyRoot';
import { ConnectionsPage } from './ConnectionsPage';

const CREATED = '2026-12-30T00:00:00Z';

/** A mail extension served by two providers, with an instance of each in one rotation. */
const handlers = [
  http.get('*/v1/user', () => HttpResponse.json({ user: { id: 'u-me', email: 'ada@example.com' } })),
  http.get('*/v1/extension', () => HttpResponse.json({ extensions: [{ id: 'ext-email', name: 'email' }] })),
  http.get('*/v1/ability', () =>
    HttpResponse.json({
      abilities: [
        { id: 'ab-send', extension_id: 'ext-email', name: 'send', friendly_name: 'Send mail' },
        { id: 'ab-inbox', extension_id: 'ext-email', name: 'inbox', friendly_name: 'Read the inbox' },
      ],
    }),
  ),
  http.get('*/v1/provider', () =>
    HttpResponse.json({
      providers: [
        { id: 'p-sg', name: 'sendgrid', friendly_name: 'SendGrid' },
        { id: 'p-imap', name: 'imap', friendly_name: 'IMAP' },
      ],
    }),
  ),
  http.get('*/v1/provider/extension', () =>
    HttpResponse.json({
      provider_extensions: [
        { id: 'pe-sg', provider_id: 'p-sg', extension_id: 'ext-email' },
        { id: 'pe-imap', provider_id: 'p-imap', extension_id: 'ext-email' },
      ],
    }),
  ),
  http.get('*/v1/extension/ability/provider', () =>
    HttpResponse.json({
      provider_extension_abilities: [
        { id: 'pea-1', provider_extension_id: 'pe-sg', ability_id: 'ab-send' },
        { id: 'pea-2', provider_extension_id: 'pe-imap', ability_id: 'ab-send' },
        { id: 'pea-3', provider_extension_id: 'pe-imap', ability_id: 'ab-inbox' },
      ],
    }),
  ),
  http.get('*/v1/provider/instance', () =>
    HttpResponse.json({
      provider_instances: [
        { id: 'i-sg', name: 'Work SendGrid', provider_id: 'p-sg', created_at: CREATED },
        { id: 'i-imap', name: 'Home mail', provider_id: 'p-imap', created_at: CREATED },
      ],
    }),
  ),
  http.get('*/v1/extension/ability/provider/instance', () =>
    HttpResponse.json({
      provider_instance_extension_abilities: [
        { id: 'ia-1', provider_instance_id: 'i-imap', provider_extension_ability_id: 'pea-3', state: true },
      ],
    }),
  ),
  http.get('*/v1/rotation', () =>
    HttpResponse.json({ rotations: [{ id: 'r-mail', name: 'Mail', extension_id: 'ext-email' }] }),
  ),
  http.get('*/v1/rotation/provider/instance', () =>
    HttpResponse.json({
      rotation_provider_instances: [
        { id: 'm1', rotation_id: 'r-mail', provider_instance_id: 'i-sg' },
        { id: 'm2', rotation_id: 'r-mail', provider_instance_id: 'i-imap' },
      ],
    }),
  ),
];

const meta: Meta<typeof ConnectionsPage> = {
  title: 'zephyrex/Connections/ConnectionsPage',
  component: ConnectionsPage,
  tags: ['autodocs'],
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof ConnectionsPage>;

export const Mail: Story = { parameters: { msw: { handlers } } };

/** Nothing set up yet: no providers, instances or rotations. */
export const NothingYet: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get('*/v1/user', () => HttpResponse.json({ user: { id: 'u-me', email: 'ada@example.com' } })),
        http.get('*/v1/extension', () => HttpResponse.json({ extensions: [] })),
        http.get('*/v1/ability', () => HttpResponse.json({ abilities: [] })),
        http.get('*/v1/provider', () => HttpResponse.json({ providers: [] })),
        http.get('*/v1/provider/extension', () => HttpResponse.json({ provider_extensions: [] })),
        http.get('*/v1/extension/ability/provider', () => HttpResponse.json({ provider_extension_abilities: [] })),
        http.get('*/v1/provider/instance', () => HttpResponse.json({ provider_instances: [] })),
        http.get('*/v1/extension/ability/provider/instance', () =>
          HttpResponse.json({ provider_instance_extension_abilities: [] }),
        ),
        http.get('*/v1/rotation', () => HttpResponse.json({ rotations: [] })),
        http.get('*/v1/rotation/provider/instance', () => HttpResponse.json({ rotation_provider_instances: [] })),
      ],
    },
  },
};
