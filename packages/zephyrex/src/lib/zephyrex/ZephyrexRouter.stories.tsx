// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { STORY_CONFIG } from '../../testing/storyRoot';
import type { ZephyrexConfig } from './types';
import { ZephyrexProvider } from './ZephyrexProvider';
import { ZephyrexRouter } from './ZephyrexRouter';

function Reports({ params }: { params: Record<string, string> }): ReactElement {
  return <h1 className='text-xl font-semibold'>{`Reports (${params['slug']})`}</h1>;
}

function ReportPage({
  params,
  searchParams,
}: {
  params: Record<string, string>;
  searchParams: Record<string, string>;
}): ReactElement {
  return (
    <article className='grid gap-1'>
      <h1 className='text-xl font-semibold [overflow-wrap:anywhere]'>{`Report: ${params['report']}`}</h1>
      <p>{`Range: ${'range' in searchParams ? searchParams['range'] : 'this week'}`}</p>
    </article>
  );
}

const CONFIG: ZephyrexConfig = {
  ...STORY_CONFIG,
  pages: [{ path: 'analytics', component: Reports }],
  extensions: [{ name: 'analytics', pages: [{ path: 'analytics/:report', component: ReportPage }] }],
};

const meta: Meta<typeof ZephyrexRouter> = {
  title: 'zephyrex/ZephyrexRouter',
  component: ZephyrexRouter,
  parameters: { nextjs: { appDirectory: true }, layout: 'padded' },
  decorators: [
    (Story) => (
      <ZephyrexProvider config={CONFIG}>
        <Story />
      </ZephyrexProvider>
    ),
  ],
  args: { searchParams: {} },
};
export default meta;

type Story = StoryObj<typeof ZephyrexRouter>;

/** An app page at a fixed path. */
export const AppPage: Story = {
  args: { params: { slug: ['analytics'] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { name: 'Reports (analytics)' })).toBeInTheDocument();
  },
};

/** An extension's page, its parameter named from the path, with the query passed through. */
export const ExtensionPage: Story = {
  args: { params: { slug: ['analytics', 'overtime'] }, searchParams: { range: 'last month' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Report: overtime' })).toBeInTheDocument();
    await expect(canvas.getByText('Range: last month')).toBeInTheDocument();
  },
};

/** A long parameter wraps in the page's heading. */
export const LongParameter: Story = {
  args: { params: { slug: ['analytics', 'overtime-by-team-and-week-for-every-site-in-the-northern-region'] } },
  decorators: [
    (Story) => (
      <div className='max-w-xs'>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading');
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  },
};
