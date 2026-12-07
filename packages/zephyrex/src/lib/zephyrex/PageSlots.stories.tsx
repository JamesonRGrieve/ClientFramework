// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { type PageSlots, PageSlotsProvider, PageWithSlots } from './PageSlots';
import { SidebarContentProvider, useSidebarContent } from '@/components/appwrapper/src/SidebarContentManager';

const TeamAnalytics = (): ReactElement => <p>Analytics: 14 shifts covered this week.</p>;
const Announcement = (): ReactElement => <p role='status'>The rota for January is published.</p>;
const QuickStats = (): ReactElement => <p>Quick stats: 3 open shifts.</p>;
const Replacement = (): ReactElement => <p>This team is managed in the HR system.</p>;

/** The shell's context sidebar, as it shows what the page and its slots put there. */
function ContextSidebar(): ReactElement {
  const { title, content } = useSidebarContent();
  return (
    <aside aria-label='Context sidebar' className='w-64 shrink-0 rounded-md border p-3 text-sm'>
      <h2 className='mb-2 font-semibold'>{title}</h2>
      {content}
    </aside>
  );
}

/** The team page as a built-in page renders it, with the slots extensions registered for it. */
function TeamWithSlots({ slots }: { slots: PageSlots }): ReactElement {
  return (
    <PageSlotsProvider slots={slots}>
      <SidebarContentProvider>
        <div className='flex gap-4'>
          <main className='flex-1 space-y-2'>
            <PageWithSlots name='team' sidebar={<p>Team: Analytical Engines</p>} sidebarTitle='Team details'>
              <h1 className='text-xl font-semibold'>Team management</h1>
            </PageWithSlots>
          </main>
          <ContextSidebar />
        </div>
      </SidebarContentProvider>
    </PageSlotsProvider>
  );
}

const meta: Meta<typeof TeamWithSlots> = {
  title: 'zephyrex/PageSlots',
  component: TeamWithSlots,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof TeamWithSlots>;

/** No extension adds anything: the page and its own sidebar. */
export const NoSlots: Story = {
  args: { slots: {} },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Team management' })).toBeInTheDocument();
    await expect(await canvas.findByText('Team: Analytical Engines')).toBeInTheDocument();
  },
};

/** Content before and after the page, and a sidebar section after the page's own, each in priority order. */
export const AroundThePage: Story = {
  args: {
    slots: {
      team: [
        { position: 'after', component: TeamAnalytics },
        { position: 'before', component: Announcement, priority: 10 },
        { position: 'sidebar', component: QuickStats },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = canvas.getByRole('main');
    await expect(main.textContent).toMatch(/January is published.*Team management.*14 shifts/);
    const sidebar = canvas.getByRole('complementary', { name: 'Context sidebar' });
    await expect(await within(sidebar).findByText('Quick stats: 3 open shifts.')).toBeInTheDocument();
  },
};

/** A replace slot stands in for the whole page, its sidebar included. */
export const Replaced: Story = {
  args: {
    slots: {
      team: [
        { position: 'replace', component: Replacement },
        { position: 'after', component: TeamAnalytics },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('This team is managed in the HR system.')).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: 'Team management' })).not.toBeInTheDocument();
    await expect(canvas.queryByText(/14 shifts/)).not.toBeInTheDocument();
  },
};

/** Slots for another page leave this one as it is. */
export const OtherPageOnly: Story = {
  args: { slots: { settings: [{ position: 'before', component: Announcement }] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('status')).not.toBeInTheDocument();
  },
};
