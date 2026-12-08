// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { createContext, type ReactElement, type ReactNode, useContext } from 'react';
import { expect, within } from 'storybook/test';
import { STORY_CONFIG } from '../../testing/storyRoot';
import { usePageSlots } from './PageSlots';
import type { ZephyrexClientExtension, ZephyrexConfig } from './types';
import { useZephyrexConfig, ZephyrexProvider } from './ZephyrexProvider';

/** The site an extension's provider puts in context, to show it wraps the app. */
const SiteContext = createContext('no site');
const SiteProvider = ({ children }: { children: ReactNode }): ReactElement => (
  <SiteContext value='Northern depot'>{children}</SiteContext>
);
const Nothing = (): null => null;

const ROTA: ZephyrexClientExtension = {
  name: 'rota',
  navItems: [
    { title: 'Rota', url: '/rota' },
    { title: 'Swaps', url: '/swaps' },
  ],
  pages: [{ path: 'rota', component: Nothing }],
  providers: [SiteProvider],
  pageSlots: { team: [{ position: 'after', component: Nothing }] },
};

/** What the app below the provider sees: its nav in order, its routes, the slots and the extension's context. */
function AppView(): ReactElement {
  const { config, navItems, routes } = useZephyrexConfig();
  const site = useContext(SiteContext);
  const teamSlots = usePageSlots('team');
  return (
    <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm'>
      <dt>App</dt>
      <dd>{config.app.name}</dd>
      <dt>Nav</dt>
      <dd data-testid='nav'>{navItems.map((item) => item.title).join(', ') || 'none'}</dd>
      <dt>Routes</dt>
      <dd data-testid='routes'>{routes.map((route) => route.path).join(', ') || 'none'}</dd>
      <dt>Team page slots</dt>
      <dd>{teamSlots.length}</dd>
      <dt>Site</dt>
      <dd data-testid='site'>{site}</dd>
    </dl>
  );
}

function Provided({ config }: { config: ZephyrexConfig }): ReactElement {
  return (
    <ZephyrexProvider config={config}>
      <AppView />
    </ZephyrexProvider>
  );
}

const meta: Meta<typeof Provided> = {
  title: 'zephyrex/ZephyrexProvider',
  component: Provided,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof Provided>;

/** A bare app: no nav, no routes, no extension context. */
export const Bare: Story = {
  args: { config: STORY_CONFIG },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('nav')).toHaveTextContent('none');
    await expect(canvas.getByTestId('site')).toHaveTextContent('no site');
  },
};

/** An app with an extension: its nav after the app's, its route, slot and provider in place. */
export const WithExtension: Story = {
  args: {
    config: {
      ...STORY_CONFIG,
      navItems: [{ title: 'Home', url: '/' }],
      pages: [{ path: 'about', component: Nothing }],
      extensions: [ROTA],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('nav')).toHaveTextContent('Home, Rota, Swaps');
    await expect(canvas.getByTestId('routes')).toHaveTextContent('about, rota');
    await expect(canvas.getByTestId('site')).toHaveTextContent('Northern depot');
  },
};

/** The app reorders the nav, hides an extension's entry and retitles another by listing its url. */
export const NavOrdered: Story = {
  args: {
    config: {
      ...STORY_CONFIG,
      navItems: [
        { title: 'Home', url: '/' },
        { title: 'Shift rota', url: '/rota' },
      ],
      navOrder: ['/rota'],
      navHidden: ['/swaps'],
      extensions: [ROTA],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('nav')).toHaveTextContent('Shift rota, Home');
  },
};
