// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { DocsLayout } from './DocsLayout';
import { SidebarProvider } from '@/components/ui/sidebar';

const meta: Meta<typeof DocsLayout> = {
  title: 'zephyrex/pages/docs/DocsLayout',
  component: DocsLayout,
  parameters: { nextjs: { appDirectory: true }, layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <SidebarProvider>
        <Story />
      </SidebarProvider>
    ),
  ],
};
export default meta;

type Story = StoryObj<typeof DocsLayout>;

/** A docs page inside the layout: the inset, padded. */
export const WithPage: Story = {
  args: {
    children: (
      <article className='grid gap-2'>
        <h1 className='text-2xl font-semibold'>Getting started</h1>
        <p>Sign in, choose your team, and the rota is on the first page.</p>
      </article>
    ),
  },
  play: async ({ canvasElement }) => {
    const main = within(canvasElement).getByRole('main');
    await expect(within(main).getByRole('heading', { name: 'Getting started' })).toBeInTheDocument();
  },
};

/** Nothing yet (a route still loading): the inset alone, no stray content. */
export const Empty: Story = {
  args: { children: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('main')).toHaveTextContent('');
  },
};
