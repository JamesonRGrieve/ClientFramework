// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { useZephyrexConfig } from '../lib/zephyrex/ZephyrexProvider';
import { TestWrapper } from './TestWrapper';

/** What a component under the wrapper sees: the app's name, its API base URL and default theme. */
function TestConfig(): ReactElement {
  const { config } = useZephyrexConfig();
  return (
    <dl className='grid grid-cols-[auto_1fr] gap-x-3 text-sm'>
      <dt>App</dt>
      <dd>{config.app.name}</dd>
      <dt>API</dt>
      <dd>{config.server.baseUrl}</dd>
      <dt>Default theme</dt>
      <dd>{config.app.defaultTheme ?? 'none'}</dd>
    </dl>
  );
}

const meta: Meta<typeof TestWrapper> = {
  title: 'Testing/TestWrapper',
  component: TestWrapper,
  tags: ['autodocs'],
  args: { children: <TestConfig /> },
};
export default meta;

type Story = StoryObj<typeof TestWrapper>;

/** The test config as it is: Test App, the local test server, the dark theme. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Test App')).toBeInTheDocument();
    await expect(canvas.getByText('http://localhost:1996')).toBeInTheDocument();
  },
};

/** A test's own config, merged over the test config: its app name, the test server kept. */
export const WithConfig: Story = {
  args: { config: { app: { name: 'Genealogy under test' } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Genealogy under test')).toBeInTheDocument();
    await expect(canvas.getByText('http://localhost:1996')).toBeInTheDocument();
  },
};
