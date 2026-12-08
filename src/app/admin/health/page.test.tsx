// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { configureApiClient } from 'zephyrex/api';
import { TestWrapper } from 'zephyrex/testing';
import HealthPage from './page';

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

/** Answers the probes UP and the health detail with `detail`'s status. */
function serving(detail: number): void {
  configureApiClient({
    fetchImpl: vi.fn<typeof fetch>(async (input) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.startsWith('/v1/health')) {
        return Promise.resolve(new Response(JSON.stringify({ detail: 'Not Found' }), { status: detail }));
      }
      return Promise.resolve(new Response(JSON.stringify({ status: 'UP', checks: [] }), { status: HTTP_OK }));
    }),
  });
}

/** The badge beside the card title `title`, in the card's header. */
function badgeOf(view: ReturnType<typeof render>, title: string): HTMLElement {
  const heading = view.getByText(title);
  const header = heading.closest('div');
  if (!(header instanceof HTMLElement)) {
    throw new Error(`No card header holds ${title}`);
  }
  return within(header).getByText(/UP|UNAVAILABLE|ERROR|\.\.\./);
}

describe('HealthPage', () => {
  it('shows the health detail as unavailable when the server does not serve it, not as an error', async () => {
    serving(HTTP_NOT_FOUND);
    const view = render(
      <TestWrapper>
        <HealthPage />
      </TestWrapper>,
    );
    expect(await view.findByText('UNAVAILABLE')).toBeInTheDocument();
    expect(badgeOf(view, '/v1/health')).toHaveTextContent('UNAVAILABLE');
    expect(view.queryByText('ERROR')).toBeNull();
  });

  it('still shows a failing health detail as an error', async () => {
    serving(HTTP_SERVER_ERROR);
    const view = render(
      <TestWrapper>
        <HealthPage />
      </TestWrapper>,
    );
    expect(await view.findByText('ERROR')).toBeInTheDocument();
    expect(badgeOf(view, '/v1/health')).toHaveTextContent('ERROR');
  });
});
