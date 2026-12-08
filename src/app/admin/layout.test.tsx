// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper, testConfig, withSession } from 'zephyrex/testing';
import AdminLayout from './layout';

const HTTP_OK = 200;
const ROOT_ONLY = "These pages are for the server's root account.";

/** The layout over a page, with GET /v1/user answering `user` (null: never answering). */
const renderAs = (user: { is_root?: boolean } | null): ReturnType<typeof render> => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (user === null) {
        return new Promise<Response>(() => {
          // The user never arrives: the layout is still loading.
        });
      }
      const body =
        url.replace(testConfig.server.baseUrl, '') === '/v1/user' ? { user: { id: 'u1', email: 'a@b.c', ...user } } : {};
      return Promise.resolve(new Response(JSON.stringify(body), { status: HTTP_OK }));
    }),
  );
  return render(
    <TestWrapper>
      <AdminLayout>
        <h1>Health</h1>
      </AdminLayout>
    </TestWrapper>,
  );
};

describe('AdminLayout', () => {
  let signOut = (): void => undefined;
  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('shows the page to the ROOT account', async () => {
    const view = renderAs({ is_root: true });
    expect(await view.findByRole('heading', { name: 'Health' })).toBeInTheDocument();
    expect(view.queryByText(ROOT_ONLY)).not.toBeInTheDocument();
  });

  it.each([
    ['an account that is not ROOT', { is_root: false }],
    ['a server that does not say', {}],
  ])('shows %s a note in place of the page', async (_who, user) => {
    const view = renderAs(user);
    expect(await view.findByRole('status')).toHaveTextContent(ROOT_ONLY);
    expect(view.queryByRole('heading', { name: 'Health' })).not.toBeInTheDocument();
  });

  it('shows neither the page nor the note while the user loads', () => {
    const view = renderAs(null);
    expect(view.queryByRole('heading', { name: 'Health' })).not.toBeInTheDocument();
    expect(view.queryByText(ROOT_ONLY)).not.toBeInTheDocument();
  });
});
