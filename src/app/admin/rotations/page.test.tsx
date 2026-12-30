// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { configureApiClient } from 'zephyrex/api';
import { TestWrapper, testConfig, withSession } from 'zephyrex/testing';
import RotationsPage from './page';

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const JSON_HEADERS = { 'content-type': 'application/json' };

type FetchMock = Mock<(input: string) => Promise<Response>>;
const SHOW_DELETED = 'Show deleted';
const LIVE = { id: 'r1', name: 'primary', description: 'The main models', extension_id: null };
const GONE = { id: 'r2', name: 'retired', description: null, deleted_at: '2026-12-01T00:00:00Z' };
const MEMBER = { id: 'm1', rotation_id: 'r1', provider_instance_id: 'i1', parent_id: null };

/** Serves GET /v1/user as `user`, and the rotation lists by whether they ask for deleted rows. */
const serve = (user: { is_root: boolean }, refuseDeleted = false): FetchMock => {
  const fetchMock: FetchMock = vi.fn(async (input: string) => {
    const url = new URL(input.replace(testConfig.server.baseUrl, ''), 'http://test');
    const deleted = url.searchParams.get('include_deleted') === 'true';
    if (deleted && refuseDeleted) {
      return Promise.resolve(
        new Response(JSON.stringify({ detail: 'Forbidden' }), { status: HTTP_FORBIDDEN, headers: JSON_HEADERS }),
      );
    }
    const bodies: Record<string, object> = {
      '/v1/user': { user: { id: 'u1', email: 'a@b.c', ...user } },
      // Each list answers its rows under the resource's plural, as the server's list routes do.
      '/v1/rotation': { rotations: deleted ? [LIVE, GONE] : [LIVE] },
      '/v1/rotation/provider/instance': { rotation_provider_instances: [MEMBER] },
      // The shell asks which extensions the server runs; an empty list, as testing/msw's default
      // answers, keeps its "extensions unavailable" banner out of the page's alerts.
      '/v1/extension': { extensions: [] },
    };
    return Promise.resolve(
      new Response(JSON.stringify(bodies[url.pathname] ?? {}), { status: HTTP_OK, headers: JSON_HEADERS }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const asked = (fetchMock: FetchMock): string[] => fetchMock.mock.calls.map(([url]) => url);

const renderPage = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <RotationsPage />
    </TestWrapper>,
  );

describe('RotationsPage, Show deleted', () => {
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

  it('offers no switch to an account that is not ROOT, and never asks for deleted rows', async () => {
    const fetchMock = serve({ is_root: false });
    renderPage();
    expect(await screen.findByText('primary')).toBeInTheDocument();
    expect(screen.queryByLabelText(SHOW_DELETED)).not.toBeInTheDocument();
    expect(asked(fetchMock).some((url) => url.includes('include_deleted'))).toBe(false);
  });

  it('lets ROOT read deleted rows, each marked Deleted', async () => {
    const fetchMock = serve({ is_root: true });
    renderPage();
    expect(await screen.findByText('primary')).toBeInTheDocument();
    expect(screen.queryByText('retired')).not.toBeInTheDocument();

    await userEvent.click(await screen.findByLabelText(SHOW_DELETED));
    const row = (await screen.findByText('retired')).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row ?? document.body).getByText('Deleted')).toHaveAttribute('title', `Deleted ${GONE.deleted_at}`);
    expect(within(screen.getByText('primary').closest('tr') ?? document.body).queryByText('Deleted')).toBeNull();
    const deletedReads = asked(fetchMock)
      .map((url) => new URL(url, 'http://test'))
      .filter((url) => url.searchParams.get('include_deleted') === 'true');
    expect(deletedReads.map((url) => url.pathname)).toContain('/v1/rotation');
  });

  it('says so when the server refuses deleted rows', async () => {
    serve({ is_root: true }, true);
    renderPage();
    await userEvent.click(await screen.findByLabelText(SHOW_DELETED));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent('Only the root account can read deleted rows.');
  });

  it('shows each rotation’s description, and each member’s rotation and instance', async () => {
    serve({ is_root: false });
    renderPage();
    expect(await screen.findByText('The main models')).toBeInTheDocument();
    const member = (await screen.findByText(MEMBER.provider_instance_id)).closest('tr');
    expect(within(member ?? document.body).getByText(MEMBER.rotation_id)).toBeInTheDocument();
  });
});
