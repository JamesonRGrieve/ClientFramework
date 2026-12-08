// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { type ReactElement, type ReactNode, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DEFAULT_SIDEBAR_TITLE, SidebarContent, SidebarContentProvider, useSidebarContent } from './SidebarContentManager';
import { Button } from '@/components/ui/button';

const FILTERS = 'Filters';
const SIDEBAR = 'Context sidebar';
const LONG_TITLE = 'Everything this page lets you narrow, sort and group the list by';

/** The context sidebar as the shell shows it: the title a page set, and its content, or that it has none. */
function ContextSidebar(): ReactElement {
  const { title, content } = useSidebarContent();
  return (
    <aside aria-label={SIDEBAR} className='w-64 shrink-0 rounded-md border p-3'>
      <h2 className='mb-2 text-sm font-semibold [overflow-wrap:anywhere]'>{title}</h2>
      {content ?? <p className='text-sm text-muted-foreground'>This page adds nothing here.</p>}
    </aside>
  );
}

/** A page that fills the sidebar while it is shown, and can stop. */
function Page({ title, children }: { title?: string; children?: ReactNode }): ReactElement {
  const [shown, setShown] = useState(children !== undefined);
  return (
    <main className='flex-1 space-y-2'>
      <p>The page.</p>
      {children !== undefined && (
        <Button variant='outline' onClick={() => setShown((now) => !now)}>
          {shown ? 'Leave the sidebar' : 'Fill the sidebar'}
        </Button>
      )}
      {shown && children !== undefined && (
        <SidebarContent {...(title === undefined ? {} : { title })}>{children}</SidebarContent>
      )}
    </main>
  );
}

function Shell({ title, children }: { title?: string; children?: ReactNode }): ReactElement {
  return (
    <SidebarContentProvider>
      <div className='flex gap-4'>
        <Page {...(title === undefined ? {} : { title })}>{children}</Page>
        <ContextSidebar />
      </div>
    </SidebarContentProvider>
  );
}

const meta: Meta<typeof Shell> = {
  title: 'appwrapper/SidebarContentManager',
  component: Shell,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof Shell>;

/** No page has set anything: the default title, and no content. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const sidebar = within(within(canvasElement).getByRole('complementary', { name: SIDEBAR }));
    await expect(sidebar.getByRole('heading', { name: DEFAULT_SIDEBAR_TITLE })).toBeInTheDocument();
    await expect(sidebar.getByText('This page adds nothing here.')).toBeInTheDocument();
  },
};

/** A page's filters in the sidebar; when the page stops, the sidebar is back to its default. */
export const PageContent: Story = {
  args: {
    title: FILTERS,
    children: (
      <ul className='space-y-1 text-sm'>
        <li>Status: open</li>
        <li>Owner: anyone</li>
      </ul>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sidebar = within(canvas.getByRole('complementary', { name: SIDEBAR }));
    await expect(await sidebar.findByRole('heading', { name: FILTERS })).toBeInTheDocument();
    await expect(sidebar.getByText('Status: open')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Leave the sidebar' }));
    await waitFor(() => expect(sidebar.getByRole('heading', { name: DEFAULT_SIDEBAR_TITLE })).toBeInTheDocument());
  },
};

/** A long title wraps inside the sidebar rather than widening it. */
export const LongTitle: Story = {
  args: { title: LONG_TITLE, children: <p className='text-sm'>Group by: none</p> },
  play: async ({ canvasElement }) => {
    const sidebar = within(canvasElement).getByRole('complementary', { name: SIDEBAR });
    const heading = await within(sidebar).findByRole('heading', { name: LONG_TITLE });
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  },
};
