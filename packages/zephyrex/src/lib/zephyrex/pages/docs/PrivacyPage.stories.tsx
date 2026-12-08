// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { withZephyrexApi } from '../../../../testing/storyRoot';
import { PrivacyPage } from './PrivacyPage';
import { DocsLayout } from './DocsLayout';
import { SidebarProvider } from '@/components/ui/sidebar';

const meta: Meta<typeof PrivacyPage> = {
  title: 'zephyrex/pages/docs/PrivacyPage',
  component: PrivacyPage,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  decorators: [
    (Story) => (
      // As an app mounts it: the docs routes' layout, inside the app shell's sidebar provider.
      <SidebarProvider>
        <DocsLayout>
          <Story />
        </DocsLayout>
      </SidebarProvider>
    ),
    withZephyrexApi,
  ],
};
export default meta;

type Story = StoryObj<typeof PrivacyPage>;

/** A policy with its own title: that heading is the page's one h1. */
export const OwnTitle: Story = {
  args: { content: '# Our privacy policy\n\nWe keep what we need to run your account, and nothing else.' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Our privacy policy' })).toBeInTheDocument();
  },
};

/** No title of its own: "Privacy policy" heads it, and a table lays out as a table. */
export const Untitled: Story = {
  args: {
    content:
      'We keep what we need.\n\n| What | Why | How long |\n| --- | --- | --- |\n| Email | Signing in | Until you leave |\n| Time zone | Showing your shifts in your time | Until you change it |',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
    await expect(canvas.getByRole('table')).toHaveTextContent('Until you leave');
  },
};

/** A long policy: sections, lists and a long unbroken address that wraps rather than widening the page. */
export const Long: Story = {
  args: {
    content: [
      '# Privacy policy',
      ...['What we collect', 'Why we collect it', 'Who we share it with', 'How long we keep it', 'Your rights'].map(
        (section) =>
          `## ${section}\n\nWe explain ${section.toLowerCase()} here, in plain words.\n\n- One point.\n- Another point.`,
      ),
      'Write to privacy-requests-for-every-team-and-every-app@example.com with any question.',
    ].join('\n\n'),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('heading', { level: 2 })).toHaveLength(5);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

/** An empty policy file: the title still heads the page. */
export const Empty: Story = {
  args: { content: '' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
  },
};
