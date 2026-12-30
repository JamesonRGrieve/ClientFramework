// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { withSignedIn, withZephyrexApi } from '../../../../testing/storyRoot';
import { Connections } from './Connections';

const CREATED = '2026-12-30T00:00:00Z';
const HTTP_UNAVAILABLE = 503;

/** An AI extension and an email one, each with a provider, an instance and a rotation. */
const catalog = [
  http.get('*/v1/user', () => HttpResponse.json({ user: { id: 'u-me', email: 'ada@example.com' } })),
  http.get('*/v1/extension', () =>
    HttpResponse.json({
      extensions: [
        { id: 'ext-ai', name: 'ai' },
        { id: 'ext-email', name: 'email' },
      ],
    }),
  ),
  http.get('*/v1/ability', () =>
    HttpResponse.json({
      abilities: [
        { id: 'ab-chat', extension_id: 'ext-ai', name: 'chat', friendly_name: 'Chat' },
        { id: 'ab-send', extension_id: 'ext-email', name: 'send', friendly_name: 'Send mail' },
      ],
    }),
  ),
  http.get('*/v1/provider', () =>
    HttpResponse.json({
      providers: [
        { id: 'p-oai', name: 'openai', friendly_name: 'OpenAI' },
        { id: 'p-sg', name: 'sendgrid', friendly_name: 'SendGrid' },
      ],
    }),
  ),
  http.get('*/v1/provider/extension', () =>
    HttpResponse.json({
      provider_extensions: [
        { id: 'pe-oai', provider_id: 'p-oai', extension_id: 'ext-ai' },
        { id: 'pe-sg', provider_id: 'p-sg', extension_id: 'ext-email' },
      ],
    }),
  ),
  http.get('*/v1/extension/ability/provider', () =>
    HttpResponse.json({
      provider_extension_abilities: [
        { id: 'pea-chat', provider_extension_id: 'pe-oai', ability_id: 'ab-chat' },
        { id: 'pea-send', provider_extension_id: 'pe-sg', ability_id: 'ab-send' },
      ],
    }),
  ),
  http.get('*/v1/provider/instance', () =>
    HttpResponse.json({
      provider_instances: [
        { id: 'i-oai', name: 'GPT', provider_id: 'p-oai', model_name: 'gpt-5', created_at: CREATED },
        { id: 'i-sg', name: 'Work SendGrid', provider_id: 'p-sg', enabled: false, created_at: CREATED },
      ],
    }),
  ),
  http.get('*/v1/extension/ability/provider/instance', () =>
    HttpResponse.json({
      provider_instance_extension_abilities: [
        { id: 'ia-chat', provider_instance_id: 'i-oai', provider_extension_ability_id: 'pea-chat', state: true },
      ],
    }),
  ),
  http.get('*/v1/rotation/provider/instance', () =>
    HttpResponse.json({
      rotation_provider_instances: [
        { id: 'm1', rotation_id: 'r-ai', provider_instance_id: 'i-oai' },
        { id: 'm2', rotation_id: 'r-mail', provider_instance_id: 'i-sg' },
      ],
    }),
  ),
];

const rotations = http.get('*/v1/rotation', () =>
  HttpResponse.json({
    rotations: [
      { id: 'r-ai', name: 'Thinking', extension_id: 'ext-ai', description: 'The models agents think with' },
      { id: 'r-mail', name: 'Mail', extension_id: 'ext-email' },
    ],
  }),
);

const meta: Meta<typeof Connections> = {
  title: 'zephyrex/Connections/Connections',
  component: Connections,
  tags: ['autodocs'],
  parameters: { nextjs: { appDirectory: true }, layout: 'padded' },
  decorators: [withSignedIn, withZephyrexApi],
};
export default meta;

type Story = StoryObj<typeof Connections>;

export const Everything: Story = { parameters: { msw: { handlers: [...catalog, rotations] } } };

/** The rotations could not be read: the page says so, and shows the rest. */
export const RotationsDown: Story = {
  parameters: {
    msw: {
      handlers: [
        ...catalog,
        http.get('*/v1/rotation', () => HttpResponse.json({ detail: 'Server unavailable' }, { status: HTTP_UNAVAILABLE })),
      ],
    },
  },
};
