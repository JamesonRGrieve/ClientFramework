// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { YOUR_TEAMS_ANCHOR } from '../../../authPath';
import { notifySessionChanged } from '../../../sessionSignal';
import { forgetDeletion } from './deletionNotice';
import { Manage } from './Manage';
import { detectTimezone } from './profileModel';
import { withSession } from '@/testing/session';
import { TestWrapper, testConfig, wrapperWith } from '@/testing/TestWrapper';

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const PROFILE = { id: 'u1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lovelace', timezone: 'Europe/London' };

const YOUR_TEAMS = 'Your teams';
const DELETED = 'Your account is deleted';
const CONFIRM_DELETE = 'Type “delete” to confirm';
const DELETE_ACCOUNT = 'Delete my account';
/** A version to delete over: without one the delete is refused before it is sent. */
const CREATED = '2026-01-01T00:00:00';
const DELETE_USER = 'DELETE /v1/user';
/** Long enough for a refetch a focus set off to have been sent. */
const SETTLE_MS = 50;

type FetchMock = Mock<(url: string, init?: RequestInit) => Promise<Response>>;

/** Answers by path, or by method and path (`DELETE /v1/user`) where those differ. */
const serve = (routes: Record<string, { status?: number; body: object }>): FetchMock => {
  const byPath = new Map(Object.entries(routes));
  const fetchMock: FetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const [path = ''] = url.replace(testConfig.server.baseUrl, '').split('?');
    const route = byPath.get(`${init?.method ?? 'GET'} ${path}`) ?? byPath.get(path);
    return Promise.resolve(new Response(JSON.stringify(route?.body ?? {}), { status: route?.status ?? HTTP_OK }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const ACCOUNT = {
  '/v1/extension': { body: { extensions: [] } },
  '/v1/user': { body: { user: PROFILE } },
  '/v1/team': { body: { teams: [{ id: 't1', name: 'Analytical Engines', description: null }] } },
  '/v1/user/password-policy': { body: { min_length: 8, max_bytes: 72, require_letter: true, require_digit: true } },
};

describe('Manage', () => {
  let signOut: () => void;

  beforeEach(() => {
    signOut = withSession();
  });

  afterEach(() => {
    signOut();
    forgetDeletion();
    vi.unstubAllGlobals();
    window.location.hash = '';
  });

  it("shows the user's profile, password, extension sections and teams", async () => {
    serve(ACCOUNT);
    const view = render(
      <TestWrapper>
        <Manage heading='Your account' sections={<p>Two-factor authentication</p>} />
      </TestWrapper>,
    );
    // The page's one h1, not an h2 under the frame's title.
    expect(view.getByRole('heading', { level: 1, name: 'Your account' })).toBeInTheDocument();
    // Its cards sit straight under the h1, so they are h2s: the outline never skips a level.
    expect(await view.findByRole('heading', { level: 2, name: 'Teams' })).toBeInTheDocument();
    expect(view.getByRole('button', { name: `Back to ${testConfig.app.name}` })).toBeInTheDocument();
    const teams = await view.findByRole('list', { name: YOUR_TEAMS });
    expect(within(teams).getByRole('link', { name: 'Analytical Engines' })).toHaveAttribute('href', '/team/t1');
    expect(view.getByRole('form', { name: 'Change password' })).toBeInTheDocument();
    expect(view.getByText('Two-factor authentication')).toBeInTheDocument();
    // The server's self-service export, downloaded straight from the link.
    expect(view.getByRole('link', { name: 'Download my data' })).toHaveAttribute(
      'href',
      `${testConfig.server.baseUrl}/v1/privacy/export`,
    );
  });

  it('deletes the account over the version it loaded, says what the server kept, then signs out', async () => {
    const fetchMock = serve({
      ...ACCOUNT,
      '/v1/user': { body: { user: { ...PROFILE, created_at: CREATED } } },
      [DELETE_USER]: { body: { retained: { billing: '2033-12-31T00:00:00Z' } } },
    });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const { useRouter } = await import('next/navigation.js');
    // The setup's router, with a push of this test's own to watch.
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ ...vi.mocked(useRouter)(), push });
    const Wrapper = wrapperWith({ auth: { deletionNote: 'Your tree goes; the notes others keep stay theirs.' } });
    const view = render(
      <Wrapper>
        <Manage />
      </Wrapper>,
    );
    expect(await view.findByText('Your tree goes; the notes others keep stay theirs.')).toBeInTheDocument();
    await user.type(view.getByLabelText(CONFIRM_DELETE), 'delete');
    await user.click(view.getByRole('button', { name: DELETE_ACCOUNT }));
    // The page becomes the deletion's outcome: what is kept, and only the way out.
    expect(await view.findByRole('heading', { name: DELETED })).toBeInTheDocument();
    expect(within(view.getByRole('list', { name: 'What is kept' })).getByText('Billing')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: `Back to ${testConfig.app.name}` })).toBeNull();
    expect(push).not.toHaveBeenCalled();
    await user.click(view.getByRole('button', { name: 'Sign out' }));
    expect(push).toHaveBeenCalledWith('/user/logout');
    const deletion = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE');
    expect(new Headers(deletion?.[1]?.headers).get('If-Match')).toBe(`"${CREATED}"`);
  });

  it('asks the server nothing once the account is deleted, and keeps the outcome up when the window regains focus', async () => {
    const fetchMock = serve({
      ...ACCOUNT,
      '/v1/user': { body: { user: { ...PROFILE, created_at: CREATED } } },
      [DELETE_USER]: { body: { retained: {} } },
    });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    // No deduping or focus throttle, so a focus refetches at once if anything is still asking.
    const view = render(
      <TestWrapper>
        <SWRConfig value={{ dedupingInterval: 0, focusThrottleInterval: 0 }}>
          <Manage />
        </SWRConfig>
      </TestWrapper>,
    );
    expect(await view.findByRole('list', { name: YOUR_TEAMS })).toBeInTheDocument();
    const profileReads = (): number =>
      fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === 'GET' && url.endsWith('/v1/user')).length;
    // While the account exists, a focus does refresh it: the check after deletion can fail.
    const read = profileReads();
    fireEvent.focus(window);
    await vi.waitFor(() => {
      expect(profileReads()).toBeGreaterThan(read);
    });

    await user.type(view.getByLabelText(CONFIRM_DELETE), 'delete');
    await user.click(view.getByRole('button', { name: DELETE_ACCOUNT }));
    expect(await view.findByRole('heading', { name: DELETED })).toBeInTheDocument();
    const asked = fetchMock.mock.calls.length;
    fireEvent.focus(window);
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, SETTLE_MS);
      });
    });
    expect(fetchMock.mock.calls.length).toBe(asked);
    expect(view.getByRole('heading', { name: DELETED })).toBeInTheDocument();
  });

  it('keeps saying what the server kept after the deletion ends the session and the page is mounted again', async () => {
    // The server expires the session's cookies with its answer, as delete_account does.
    serve({
      ...ACCOUNT,
      '/v1/user': { body: { user: { ...PROFILE, created_at: CREATED } } },
      [DELETE_USER]: { body: { retained: { billing: '2033-12-31T00:00:00Z' } } },
    });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const view = render(
      <TestWrapper>
        <Manage heading='Your account' />
      </TestWrapper>,
    );
    expect(await view.findByRole('list', { name: YOUR_TEAMS })).toBeInTheDocument();
    await user.type(view.getByLabelText(CONFIRM_DELETE), 'delete');
    await user.click(view.getByRole('button', { name: DELETE_ACCOUNT }));
    expect(await view.findByRole('heading', { name: DELETED })).toBeInTheDocument();
    // The session ends: SessionScope starts the page again on a new cache, and Manage mounts afresh.
    act(() => {
      signOut();
      notifySessionChanged();
    });
    expect(await view.findByRole('heading', { name: DELETED })).toBeInTheDocument();
    expect(within(view.getByRole('list', { name: 'What is kept' })).getByText('Billing')).toBeInTheDocument();
    expect(view.queryByText(/could not be loaded/)).toBeNull();
  });

  it('drops the outcome once someone signs in again', async () => {
    serve({
      ...ACCOUNT,
      '/v1/user': { body: { user: { ...PROFILE, created_at: CREATED } } },
      [DELETE_USER]: { body: { retained: {} } },
    });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const view = render(
      <TestWrapper>
        <Manage />
      </TestWrapper>,
    );
    expect(await view.findByRole('list', { name: YOUR_TEAMS })).toBeInTheDocument();
    await user.type(view.getByLabelText(CONFIRM_DELETE), 'delete');
    await user.click(view.getByRole('button', { name: DELETE_ACCOUNT }));
    expect(await view.findByRole('heading', { name: DELETED })).toBeInTheDocument();
    act(() => {
      signOut();
      notifySessionChanged();
    });
    // Another account signs in on the same tab (a sign-in sets a new token): its own account page,
    // not the last one's outcome.
    act(() => {
      signOut = withSession('csrf-next');
      notifySessionChanged();
    });
    expect(await view.findByRole('list', { name: YOUR_TEAMS })).toBeInTheDocument();
    expect(view.queryByRole('heading', { name: DELETED })).toBeNull();
  });

  it('leaves out the password section when the app signs in without passwords', async () => {
    const fetchMock = serve(ACCOUNT);
    const Wrapper = wrapperWith({ auth: { authModes: { basic: false } } });
    const view = render(
      <Wrapper>
        <Manage />
      </Wrapper>,
    );
    expect(await view.findByRole('list', { name: YOUR_TEAMS })).toBeInTheDocument();
    expect(view.queryByRole('form', { name: 'Change password' })).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContainEqual(expect.stringContaining('password-policy'));
  });

  it('changes nothing on the server just for being opened, even for a user with no timezone', async () => {
    const fetchMock = serve({ ...ACCOUNT, '/v1/user': { body: { user: { ...PROFILE, timezone: null } } } });
    const view = render(
      <TestWrapper>
        <Manage />
      </TestWrapper>,
    );
    expect(await view.findByRole('list', { name: YOUR_TEAMS })).toBeInTheDocument();
    // The device's timezone is offered, not filled in: nothing is saved until the person picks it.
    expect(view.getByRole('combobox', { name: 'Timezone' })).toHaveValue('');
    expect(view.getByRole('button', { name: `Use this device’s timezone (${detectTimezone()})` })).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET')).toEqual([]);
  });

  it('gives the Teams card the id other pages link to, and focuses it when the link names it', async () => {
    // Exported from zephyrex for other packages' links (/user/manage#your-teams): its value is API.
    expect(YOUR_TEAMS_ANCHOR).toBe('your-teams');
    serve(ACCOUNT);
    window.location.hash = '#your-teams';
    const view = render(
      <TestWrapper>
        <Manage heading='Your account' />
      </TestWrapper>,
    );
    const teams = await view.findByRole('list', { name: YOUR_TEAMS });
    // An invitation to a team you're already in links here.
    const card = view.container.querySelector('#your-teams');
    expect(card).toContainElement(teams);
    expect(card).toHaveAttribute('tabindex', '-1');
    // It loads after the browser's own jump to the hash, so the page focuses it once it is there.
    expect(card).toHaveFocus();
  });

  it('says the teams could not be loaded, rather than leaving them out as if there were none', async () => {
    serve({ ...ACCOUNT, '/v1/team': { status: HTTP_FORBIDDEN, body: { detail: 'Not allowed to list teams' } } });
    const view = render(
      <TestWrapper>
        <Manage heading='Your account' />
      </TestWrapper>,
    );
    const problem = await view.findByRole('alert');
    expect(problem).toHaveTextContent('Your teams could not be loaded.');
    expect(problem).toHaveTextContent('Not allowed to list teams');
    expect(view.queryByRole('list', { name: YOUR_TEAMS })).toBeNull();
  });

  it('says why the account could not be loaded', async () => {
    serve({ ...ACCOUNT, '/v1/user': { status: HTTP_UNAUTHORIZED, body: { detail: 'Session has been revoked' } } });
    const view = render(
      <TestWrapper>
        <Manage />
      </TestWrapper>,
    );
    expect(await view.findByRole('alert')).toHaveTextContent('Your account could not be loaded: Session has been revoked');
  });
});
