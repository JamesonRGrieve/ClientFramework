// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { withSignedIn, withSignedOut, withZephyrexApi } from '../../testing/storyRoot';
import { AutoSettingsPanel, useActiveExtensions } from './ExtensionRegistry';
import type { ZephyrexClientExtension } from './types';

const ROTA_SETTINGS = 'Rota Settings';

const REGISTERED: ZephyrexClientExtension[] = [
  { name: 'theme', displayName: 'Theme' },
  { name: 'rota', displayName: 'Rota', serverExtension: 'ext_rota' },
  { name: 'payroll', displayName: 'Payroll', serverExtension: 'ext_payroll' },
];

/** The registered extensions the server runs, as the app sees them, each with its settings panel. */
function ActiveExtensions(): ReactElement {
  const { active, loading } = useActiveExtensions(REGISTERED);
  return (
    <section aria-label='Active extensions' aria-busy={loading} className='grid gap-2'>
      {active.map((extension) => (
        <AutoSettingsPanel key={extension.name} extensionName={extension.displayName ?? extension.name} />
      ))}
    </section>
  );
}

const runs = (...names: string[]) => ({
  msw: {
    handlers: [
      http.get('*/v1/extension', () =>
        HttpResponse.json({ extensions: names.map((name) => ({ id: name, name, description: null })) }),
      ),
    ],
  },
});

const headings = async (canvasElement: HTMLElement, expected: string[]): Promise<void> => {
  const section = within(canvasElement).getByRole('region', { name: 'Active extensions' });
  await expect(section).toHaveAttribute('aria-busy', 'false');
  const names = within(section)
    .queryAllByRole('heading')
    .map((heading) => heading.textContent);
  await expect(names).toEqual(expected);
};

const meta: Meta<typeof AutoSettingsPanel> = {
  title: 'zephyrex/ExtensionRegistry',
  component: AutoSettingsPanel,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof AutoSettingsPanel>;

/** The panel an extension without its own settings gets. */
export const SettingsPanel: Story = {
  args: { extensionName: 'Rota' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { name: ROTA_SETTINGS })).toBeInTheDocument();
  },
};

/** A long extension name wraps inside the panel. */
export const LongName: Story = {
  args: { extensionName: 'Shift swaps, cover requests and overtime approvals' },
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

/** The server runs the rota extension, not payroll: theme and rota are active. */
export const ServerRunsSome: Story = {
  render: () => <ActiveExtensions />,
  decorators: [withZephyrexApi, withSignedIn],
  parameters: runs('ext_rota'),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { name: ROTA_SETTINGS });
    await headings(canvasElement, ['Theme Settings', ROTA_SETTINGS]);
  },
};

/**
 * Signed out, nothing is asked, so the server's list stays unknown: every registered extension stays
 * in force, unconfirmed, as before the list loads (useActiveExtensions).
 */
export const SignedOut: Story = {
  render: () => <ActiveExtensions />,
  decorators: [withZephyrexApi, withSignedOut],
  parameters: runs('ext_rota'),
  // Even with a server that would drop payroll: signed out, it is never asked.
  play: async ({ canvasElement }) => {
    await headings(canvasElement, ['Theme Settings', ROTA_SETTINGS, 'Payroll Settings']);
  },
};

/** While the server's list loads: every registered extension, so nothing pops in, marked busy. */
export const Loading: Story = {
  render: () => <ActiveExtensions />,
  decorators: [withZephyrexApi, withSignedIn],
  parameters: {
    msw: {
      handlers: [
        http.get('*/v1/extension', async () => {
          await delay('infinite');
          return HttpResponse.json({ extensions: [] });
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByRole('region', { name: 'Active extensions' });
    await expect(section).toHaveAttribute('aria-busy', 'true');
    await expect(within(section).getAllByRole('heading')).toHaveLength(REGISTERED.length);
  },
};
