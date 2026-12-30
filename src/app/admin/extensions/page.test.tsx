// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient } from 'zephyrex/api';
import { TestWrapper, testConfig, withSession } from 'zephyrex/testing';
import ExtensionsCatalogPage from './page';

const HTTP_OK = 200;
const JSON_HEADERS = { 'content-type': 'application/json' };
const NO_EXTENSIONS = 'No extensions reported.';
const NO_ABILITIES = 'No abilities reported.';

/** Serves the user, and the extension and ability lists once `held` settles, each empty. */
const serve = (held: Promise<void>): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const { pathname } = new URL(input.replace(testConfig.server.baseUrl, ''), 'http://test');
      const bodies: Record<string, object> = {
        '/v1/user': { user: { id: 'u1', email: 'a@b.c' } },
        '/v1/extension': { extensions: [] },
        '/v1/ability': { abilities: [] },
      };
      if (pathname === '/v1/extension' || pathname === '/v1/ability') {
        await held;
      }
      return new Response(JSON.stringify(bodies[pathname] ?? {}), { status: HTTP_OK, headers: JSON_HEADERS });
    }),
  );
};

describe('ExtensionsCatalogPage', () => {
  let signOut = (): void => undefined;
  beforeEach(() => {
    signOut = withSession();
    // The registry hooks ride the shared API client; send it through the stubbed fetch.
    configureApiClient({ fetchImpl: async (input, init) => globalThis.fetch(input, init) });
  });

  afterEach(() => {
    signOut();
    configureApiClient({});
    vi.unstubAllGlobals();
  });

  it('says it is loading, not that nothing is there, until the lists answer', async () => {
    let release: () => void = () => undefined;
    serve(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    render(
      <TestWrapper>
        <ExtensionsCatalogPage />
      </TestWrapper>,
    );
    expect(await screen.findByText('Loading the extensions…')).toBeInTheDocument();
    expect(screen.getByText('Loading the abilities…')).toBeInTheDocument();
    expect(screen.queryByText(NO_EXTENSIONS)).toBeNull();
    expect(screen.queryByText(NO_ABILITIES)).toBeNull();
    release();
    expect(await screen.findByText(NO_EXTENSIONS)).toBeInTheDocument();
    expect(await screen.findByText(NO_ABILITIES)).toBeInTheDocument();
  });
});
