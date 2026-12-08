// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ZephyrexConfig } from './types';
import { ZephyrexProvider } from './ZephyrexProvider';
import { matchRoute, ZephyrexRouter } from './ZephyrexRouter';
import { withoutSession } from '@/testing/session';

describe('matchRoute', () => {
  it('matches literal and :named / [named] segments', () => {
    expect(matchRoute('team/:id/settings', ['team', 't1', 'settings'])).toEqual({ id: 't1' });
    expect(matchRoute('team/[id]', ['team', 't1'])).toEqual({ id: 't1' });
    expect(matchRoute('about', ['about'])).toEqual({});
  });

  it('rejects differing literals or lengths', () => {
    expect(matchRoute('team/:id', ['teams', 't1'])).toBeNull();
    expect(matchRoute('team/:id', ['team'])).toBeNull();
  });
});

/** One route pattern several tests register. */
const REPORT_PATH = 'analytics/:report';

const ShowParams = ({ params }: { params: Record<string, unknown> }): React.JSX.Element => <p>{String(params['slug'])}</p>;

const config: ZephyrexConfig = {
  server: { baseUrl: 'https://api.example.com' },
  app: { name: 'Test' },
  extensions: [{ name: 'analytics', pages: [{ path: REPORT_PATH, component: ShowParams }] }],
};

const route = (slug: string[]): ReturnType<typeof render> =>
  render(
    <ZephyrexProvider config={config}>
      <ZephyrexRouter params={{ slug }} searchParams={{}} />
    </ZephyrexProvider>,
  );

describe('ZephyrexRouter', () => {
  // Signed out the provider asks the server nothing, and every registered extension's routes stand.
  beforeEach(() => {
    withoutSession();
  });

  it('renders the extension page whose pattern matches the slug', () => {
    const view = route(['analytics', 'weekly']);
    expect(view.getByText('analytics/weekly')).toBeInTheDocument();
  });

  it('passes named segments to the page', () => {
    const ShowReport = ({ params }: { params: Record<string, unknown> }): React.JSX.Element => (
      <p>{`report=${String(params['report'])}`}</p>
    );
    const view = render(
      <ZephyrexProvider
        config={{ ...config, extensions: [{ name: 'a', pages: [{ path: REPORT_PATH, component: ShowReport }] }] }}
      >
        <ZephyrexRouter params={{ slug: ['analytics', 'weekly'] }} searchParams={{}} />
      </ZephyrexProvider>,
    );
    expect(view.getByText('report=weekly')).toBeInTheDocument();
  });

  it('hands unmatched paths to the not-found page', () => {
    expect(() => route(['analytics'])).toThrow('NEXT_NOT_FOUND');
    expect(() => route(['nothing', 'here'])).toThrow('NEXT_NOT_FOUND');
  });
});

const HTTP_OK = 200;

describe('ZephyrexRouter, for an extension the server does not run', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows its page until the server says so, then that it is not available here', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response(JSON.stringify({ extensions: [] }), { status: HTTP_OK }))),
    );
    const reports: ZephyrexConfig = {
      ...config,
      extensions: [{ name: 'reports', serverExtension: 'reports', pages: [{ path: 'reports/:id', component: ShowParams }] }],
    };
    const view = render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ZephyrexProvider config={reports}>
          <ZephyrexRouter params={{ slug: ['reports', 'r1'] }} searchParams={{}} />
        </ZephyrexProvider>
      </SWRConfig>,
    );
    expect(view.getByText('reports/r1')).toBeInTheDocument();
    expect(await view.findByRole('status')).toHaveTextContent('Not available on this server');
    expect(view.queryByText('reports/r1')).toBeNull();
  });
});

describe('routes on one path', () => {
  it('reaches the first registered, and warns in development of the second', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const Second = (): React.JSX.Element => <p>second</p>;
    withoutSession();
    const view = render(
      <ZephyrexProvider
        config={{
          ...config,
          extensions: [
            { name: 'a', pages: [{ path: REPORT_PATH, component: ShowParams }] },
            { name: 'b', pages: [{ path: REPORT_PATH, component: Second }] },
          ],
        }}
      >
        <ZephyrexRouter params={{ slug: ['analytics', 'weekly'] }} searchParams={{}} />
      </ZephyrexProvider>,
    );
    expect(view.getByText('analytics/weekly')).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"analytics/:report"'));
    warn.mockRestore();
  });
});
