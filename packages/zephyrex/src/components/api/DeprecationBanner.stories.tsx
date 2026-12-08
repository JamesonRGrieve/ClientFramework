// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, type HttpHandler, HttpResponse } from 'msw';
import { type ReactElement, useEffect, useRef } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DeprecationBanner } from './DeprecationBanner';
import { useDeprecations } from '@/hooks/api';
import { getApiClient } from '@/lib/api/client';

const SUNSET = 'Wed, 01 Jan 2031 00:00:00 GMT';
const WIDGETS = '/v1/widgets';
const REPORTS = '/v1/reports';
const LONG_RESOURCE = '/v1/organisations/acme-holdings/teams/platform-engineering/integrations/legacy-webhooks';
const DISMISS = 'Dismiss';

/** An endpoint that answers as a deprecated one does: the Deprecation header, and a Sunset when given. */
const deprecated = (path: string, sunset?: string): HttpHandler =>
  http.get(`*${path}`, () =>
    HttpResponse.json(
      {},
      { headers: sunset === undefined ? { Deprecation: 'true' } : { Deprecation: 'true', Sunset: sunset } },
    ),
  );

/**
 * Asks each path once, as the app's own requests would, after clearing any notice an earlier story
 * left in the module-level store. The banner lists what the answers said.
 */
function Requests({ paths }: { paths: readonly string[] }): ReactElement {
  const { notices, dismiss } = useDeprecations();
  // The notices already there on mount: an earlier story's.
  const earlier = useRef(notices);
  useEffect(() => {
    for (const notice of earlier.current) {
      dismiss(notice.resource);
    }
    for (const path of paths) {
      void getApiClient().get(path);
    }
  }, [dismiss, paths]);
  return <DeprecationBanner />;
}

const meta: Meta<typeof Requests> = {
  title: 'api/DeprecationBanner',
  component: Requests,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Requests>;

/** One endpoint the server is retiring, with its sunset date; dismissed, the banner goes. */
export const WithSunset: Story = {
  args: { paths: [WIDGETS] },
  parameters: { msw: { handlers: [deprecated(WIDGETS, SUNSET)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(WIDGETS)).toBeInTheDocument();
    await expect(canvas.getByText(SUNSET)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: DISMISS }));
    await waitFor(() => expect(canvas.queryByText(WIDGETS)).not.toBeInTheDocument());
  },
};

/** Deprecated with no sunset set yet: no sunset line. */
export const NoSunset: Story = {
  args: { paths: [WIDGETS] },
  parameters: { msw: { handlers: [deprecated(WIDGETS)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(WIDGETS)).toBeInTheDocument();
    await expect(canvas.queryByText(/Sunset/)).not.toBeInTheDocument();
  },
};

/** Several at once, one with a long path: each its own notice, stacked. */
export const Several: Story = {
  args: { paths: [WIDGETS, REPORTS, LONG_RESOURCE] },
  parameters: { msw: { handlers: [deprecated(WIDGETS, SUNSET), deprecated(REPORTS), deprecated(LONG_RESOURCE, SUNSET)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(LONG_RESOURCE)).toBeInTheDocument();
    await expect(canvas.getAllByRole('button', { name: DISMISS })).toHaveLength(3);
  },
};

/** Nothing deprecated: the banner renders nothing at all. */
export const NothingDeprecated: Story = {
  args: { paths: [WIDGETS] },
  parameters: { msw: { handlers: [http.get(`*${WIDGETS}`, () => HttpResponse.json({}))] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('alert')).not.toBeInTheDocument();
  },
};
