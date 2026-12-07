// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withZephyrexApi } from '../../../testing/storyRoot';
import { SidebarHeader, SidebarHeaderTitle, SidebarMain } from './SidebarHeader';
import { SidebarProvider } from '@/components/ui/sidebar';

const meta: Meta<typeof SidebarHeader> = {
  title: 'AppWrapper/SidebarHeader',
  component: SidebarHeader,
  // The sidebar renders NoScriptNav, which reads the app config, as under ZephyrexApp.
  decorators: [
    (Story) => (
      <SidebarProvider>
        <Story />
      </SidebarProvider>
    ),
    withZephyrexApi,
  ],
};
export default meta;

type Story = StoryObj<typeof SidebarHeader>;

/** A page header with its title, over the page's main area. */
export const WithTitle: Story = {
  render: () => (
    <div className='w-full'>
      <SidebarHeader>
        <SidebarHeaderTitle>Team</SidebarHeaderTitle>
      </SidebarHeader>
      <SidebarMain className='p-4'>The page’s content.</SidebarMain>
    </div>
  ),
};
