// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { delay, http, HttpResponse } from 'msw';
import { expect, within } from 'storybook/test';
import { STORY_CONFIG, withZephyrexApi } from '../../../../testing/storyRoot';
import { ApiReferencePage } from './ApiReferencePage';
import { DocsLayout } from './DocsLayout';
import { SidebarProvider } from '@/components/ui/sidebar';

const OPENAPI = '*/openapi.json';
const REST_DOCS = 'REST API Documentation';
const PRIVATE = 'This server doesn’t publish its REST reference.';

const meta: Meta<typeof ApiReferencePage> = {
  title: 'zephyrex/pages/docs/ApiReferencePage',
  component: ApiReferencePage,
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

type Story = StoryObj<typeof ApiReferencePage>;

/** The server publishes its reference: a link to its redoc page. */
export const Published: Story = {
  parameters: { msw: { handlers: [http.head(OPENAPI, () => new HttpResponse(null, { status: 200 }))] } },
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole('link', { name: REST_DOCS });
    await expect(link).toHaveAttribute('href', `${STORY_CONFIG.server.baseUrl}/redoc`);
  },
};

/** A production server keeps it private: said so, and no link. */
export const Private: Story = {
  parameters: { msw: { handlers: [http.head(OPENAPI, () => new HttpResponse(null, { status: 404 }))] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(PRIVATE)).toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: REST_DOCS })).not.toBeInTheDocument();
  },
};

/**
 * No server answers at all (a lite app, or one that is down): with no answer it is unknown whether the
 * reference is private, so the page says it could not check, and shows neither a link nor a refusal.
 */
export const NoServer: Story = {
  parameters: { msw: { handlers: [http.head(OPENAPI, () => HttpResponse.error())] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Whether this server publishes its REST reference could not be checked.'),
    ).toBeInTheDocument();
    await expect(canvas.queryByText(PRIVATE)).not.toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: REST_DOCS })).not.toBeInTheDocument();
  },
};

/** While the check is out: the heading alone, neither a link nor a refusal. */
export const Checking: Story = {
  parameters: {
    msw: {
      handlers: [
        http.head(OPENAPI, async () => {
          await delay('infinite');
          return new HttpResponse(null, { status: 200 });
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'API reference' })).toBeInTheDocument();
    await expect(canvas.queryByText(PRIVATE)).not.toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: REST_DOCS })).not.toBeInTheDocument();
  },
};
