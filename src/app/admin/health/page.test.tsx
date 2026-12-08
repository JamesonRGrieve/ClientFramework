// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient } from 'zephyrex/api';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import HealthPage from './page';

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;
const HTTP_UNAVAILABLE = 503;
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const READINESS = '/v1/health/readiness';

/** A JSON answer. */
const answer = (status: number, body: object): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: JSON_HEADERS }));

/** How the server answers readiness: a status and a body. */
interface Readiness {
  status: number;
  body: object;
}

const READY: Readiness = { status: HTTP_OK, body: { status: 'ready', problems: [] } };

/**
 * Serves the user (ROOT or not), liveness `ok`, and readiness as given, all through the global fetch
 * (the REST client is pointed at it too); returns the paths asked.
 */
function serving(isRoot: boolean, readiness: Readiness): string[] {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = (input instanceof Request ? input.url : input.toString()).replace(testConfig.server.baseUrl, '');
      const path = url.split('?')[0] ?? '';
      asked.push(path);
      if (path === '/v1/user') {
        return answer(HTTP_OK, { user: { id: 'u1', email: 'op@example.com', is_root: isRoot } });
      }
      if (path === READINESS) {
        return answer(readiness.status, readiness.body);
      }
      return answer(HTTP_OK, path === '/healthz' ? { status: 'ok' } : {});
    }),
  );
  return asked;
}

/** The badge beside the card title `title`, in the card's header. */
function badgeOf(view: ReturnType<typeof render>, title: string): HTMLElement {
  const header = view.getByText(title).closest('div');
  if (!(header instanceof HTMLElement)) {
    throw new Error(`No card header holds ${title}`);
  }
  return within(header).getByText(/^(ok|ready|not_ready|UNAVAILABLE|NEEDS AN ADMINISTRATOR|ERROR|\.\.\.)$/);
}

const shown = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <HealthPage />
    </TestWrapper>,
  );

describe('HealthPage', () => {
  beforeEach(() => {
    configureApiClient({ fetchImpl: async (input, init) => globalThis.fetch(input, init) });
  });

  afterEach(() => {
    configureApiClient({});
    vi.unstubAllGlobals();
  });

  it('shows ROOT liveness and readiness, with no problems while ready', async () => {
    serving(true, READY);
    const view = shown();
    expect(await view.findByText('ready')).toBeInTheDocument();
    expect(badgeOf(view, READINESS)).toHaveTextContent('ready');
    expect(badgeOf(view, '/healthz')).toHaveTextContent('ok');
    expect(view.getByText('No problems reported.')).toBeInTheDocument();
  });

  it("lists a not-ready server's problems from its 503", async () => {
    serving(true, {
      status: HTTP_UNAVAILABLE,
      body: { detail: { status: 'not_ready', problems: ['db_unreachable', 'provider_down:openai'] } },
    });
    const view = shown();
    expect(await view.findByText('not_ready')).toBeInTheDocument();
    expect(view.getByText('db_unreachable')).toBeInTheDocument();
    expect(view.getByText('provider_down:openai')).toBeInTheDocument();
    expect(view.queryByText('ERROR')).toBeNull();
  });

  it('neither asks nor shows readiness for an account other than ROOT', async () => {
    const asked = serving(false, READY);
    const view = shown();
    expect(await view.findByText('ok')).toBeInTheDocument();
    expect(view.queryByText(READINESS)).toBeNull();
    expect(asked).not.toContain(READINESS);
  });

  it('shows readiness as unavailable on a server without the route', async () => {
    serving(true, { status: HTTP_NOT_FOUND, body: { detail: 'Not Found' } });
    const view = shown();
    expect(await view.findByText('UNAVAILABLE')).toBeInTheDocument();
    expect(badgeOf(view, READINESS)).toHaveTextContent('UNAVAILABLE');
  });

  it('says readiness needs an administrator if the server still refuses', async () => {
    serving(true, { status: HTTP_FORBIDDEN, body: { detail: 'Forbidden' } });
    const view = shown();
    expect(await view.findByText('NEEDS AN ADMINISTRATOR')).toBeInTheDocument();
  });

  it('still shows a failing readiness read as an error', async () => {
    serving(true, { status: HTTP_SERVER_ERROR, body: { detail: 'Boom' } });
    const view = shown();
    expect(await view.findByText('ERROR')).toBeInTheDocument();
    expect(badgeOf(view, READINESS)).toHaveTextContent('ERROR');
  });
});
