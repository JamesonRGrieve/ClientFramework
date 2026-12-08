// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withZephyrexApi } from '../../../testing/storyRoot';
import { SidebarPage } from './SidebarPage';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';

const meta: Meta<typeof SidebarPage> = {
  title: 'AppWrapper/SidebarPage',
  component: SidebarPage,
  // The sidebar renders NoScriptNav, which reads the app config, as under ZephyrexApp. A page sits in
  // the shell's inset (a column), as every layout mounts it: its header above its main.
  decorators: [
    (Story) => (
      <SidebarProvider>
        <SidebarInset>
          <Story />
        </SidebarInset>
      </SidebarProvider>
    ),
    withZephyrexApi,
  ],
};
export default meta;

type Story = StoryObj<typeof SidebarPage>;

export const Default: Story = {
  args: { title: 'Providers', children: <p className='p-4'>A page inside the sidebar layout.</p> },
};
