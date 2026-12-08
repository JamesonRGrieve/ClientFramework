// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, type RenderResult, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { z } from 'zod';
import { ConsentPage, FRESH_SIGN_IN, REQUEST_CLOSED } from './ConsentPage';
import { AUTHORIZE_REQUESTS_ENDPOINT, type PendingAuthorization } from './oauthProviderApi';

const REQUEST = `${testConfig.server.baseUrl}${AUTHORIZE_REQUESTS_ENDPOINT}/r1`;
const DECISION = `${REQUEST}/decision`;
const LOGOUT = `${testConfig.server.baseUrl}/v1/user/logout`;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
// Not a 429 or a 5xx: the client retries those, and a retry outlives the test that started it.
const SCOPES_REFUSED = 'Choose at least one of the scopes the app asked for';
const APPROVED = 'https://app.example.com/callback?code=c1&state=s1';
const CALENDAR = 'Use “calendar”';
const DENIED = 'https://app.example.com/callback?error=access_denied&state=s1';

const json = (body: object, status = HTTP_OK): Response => new Response(JSON.stringify(body), { status });

const PENDING: PendingAuthorization = {
  request_id: 'r1',
  client_id: 'c1',
  client_name: 'Notes App',
  redirect_uri: 'https://app.example.com/callback',
  scopes: ['openid', 'email', 'calendar'],
  granted_scopes: ['openid'],
  prompt: [],
  max_age: null,
  expires_at: '2026-12-08T13:30:00Z',
};

const renderAt = (query: Record<string, string>): RenderResult =>
  render(
    <TestWrapper>
      <ConsentPage searchParams={query} />
    </TestWrapper>,
  );

/** The address a request was sent to, however fetch was called. */
function urlOf(input: RequestInfo | URL): string {
  if (input instanceof Request) {
    return input.url;
  }
  return input instanceof URL ? input.href : input;
}

/** A decision as the page sends it. */
const SentDecisionSchema = z.object({ approve: z.boolean(), scopes: z.array(z.string()).optional() });

const sentBodies = (fetchMock: Mock<typeof fetch>, url: string): z.infer<typeof SentDecisionSchema>[] =>
  fetchMock.mock.calls
    .filter(([sent]) => urlOf(sent) === url)
    .map(([, init]) => SentDecisionSchema.parse(JSON.parse(typeof init?.body === 'string' ? init.body : 'null')));

describe('ConsentPage', () => {
  let pending: PendingAuthorization | null;
  let decision: () => Response;
  let fetchMock: Mock<typeof fetch>;
  let assign: Mock<(url: string) => void>;

  beforeEach(() => {
    pending = PENDING;
    decision = (): Response => json({ redirect_to: APPROVED });
    fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = urlOf(input);
      if (url === REQUEST) {
        return Promise.resolve(
          pending === null ? json({ detail: 'No pending authorization request' }, HTTP_NOT_FOUND) : json(pending),
        );
      }
      if (url === DECISION) {
        return Promise.resolve(decision());
      }
      // The rest of the app shell's requests, and the sign-out.
      return Promise.resolve(json({}));
    });
    vi.stubGlobal('fetch', fetchMock);
    assign = vi.fn<(url: string) => void>();
    vi.stubGlobal('location', { ...window.location, href: 'http://localhost/oauth/consent?request_id=r1', assign });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the app's request: its name, where it sends you back, and each scope in plain words", async () => {
    const view = renderAt({ request_id: 'r1' });
    expect(await view.findByText('Notes App wants to use your account')).toBeInTheDocument();
    expect(view.getByText('app.example.com')).toBeInTheDocument();
    const asked = view.getByRole('list', { name: 'What the app asks for' });
    expect(within(asked).getByLabelText(/Know which account is yours/)).toBeChecked();
    // Only the scope allowed before says so.
    expect(within(asked).getAllByText(/you allowed this before/)).toHaveLength(1);
    expect(within(asked).getByLabelText('See your email address')).toBeChecked();
    expect(within(asked).getByLabelText(CALENDAR)).toBeChecked();
    // The app's name is text, never a link to its address.
    expect(view.queryByRole('link')).toBeNull();
  });

  it('approves the scopes kept, then sends the browser exactly where the server says', async () => {
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    await user.click(await view.findByLabelText(CALENDAR));
    await user.click(view.getByRole('button', { name: 'Allow' }));
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(APPROVED);
    });
    expect(sentBodies(fetchMock, DECISION)).toEqual([{ approve: true, scopes: ['openid', 'email'] }]);
  });

  it('denies, and sends the browser back with the refusal', async () => {
    decision = (): Response => json({ redirect_to: DENIED });
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    await user.click(await view.findByRole('button', { name: 'Deny' }));
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(DENIED);
    });
    expect(sentBodies(fetchMock, DECISION)).toEqual([{ approve: false }]);
  });

  it('keeps openid and the last scope left', async () => {
    pending = { ...PENDING, scopes: ['openid', 'email'] };
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    expect(await view.findByLabelText(/Know which account is yours/)).toBeDisabled();
    pending = { ...PENDING, scopes: ['email', 'calendar'], granted_scopes: [] };
    view.unmount();
    const other = renderAt({ request_id: 'r1' });
    await user.click(await other.findByLabelText('See your email address'));
    expect(other.getByLabelText(CALENDAR)).toBeDisabled();
  });

  it('sends one decision however often Allow is clicked', async () => {
    const held = Promise.withResolvers<Response>();
    decision = (): Response => json({ redirect_to: APPROVED });
    fetchMock.mockImplementation(async (input) => {
      const url = urlOf(input);
      if (url === DECISION) {
        return held.promise;
      }
      return Promise.resolve(url === REQUEST ? json(PENDING) : json({}));
    });
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    const allow = await view.findByRole('button', { name: 'Allow' });
    await user.click(allow);
    await user.click(allow);
    expect(allow).toBeDisabled();
    expect(view.getByRole('button', { name: 'Deny' })).toBeDisabled();
    held.resolve(decision());
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledTimes(1);
    });
    expect(sentBodies(fetchMock, DECISION)).toHaveLength(1);
  });

  it('says a request that is gone is closed, and sends the browser nowhere', async () => {
    pending = null;
    const view = renderAt({ request_id: 'r1' });
    expect(await view.findByText(REQUEST_CLOSED)).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Allow' })).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it('says so when the page is opened without a request', async () => {
    const view = renderAt({});
    expect(await view.findByText(REQUEST_CLOSED)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([sent]) => urlOf(sent).startsWith(REQUEST))).toBe(false);
  });

  it('closes when the request was answered elsewhere before the decision arrived', async () => {
    decision = (): Response => json({ detail: 'No pending authorization request' }, HTTP_NOT_FOUND);
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    await user.click(await view.findByRole('button', { name: 'Allow' }));
    expect(await view.findByText(REQUEST_CLOSED)).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it("shows the server's reason when it refuses the decision, and lets the user try again", async () => {
    decision = (): Response => json({ detail: SCOPES_REFUSED }, HTTP_BAD_REQUEST);
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    await user.click(await view.findByRole('button', { name: 'Allow' }));
    expect(await view.findByText(SCOPES_REFUSED)).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Allow' })).toBeEnabled();
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ['prompt=login', { prompt: ['login'] }],
    ['max_age', { max_age: 300 }],
  ])('asks for a fresh sign-in before approving a %s request, and posts nothing', async (_name, asks) => {
    pending = { ...PENDING, ...asks };
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    expect(await view.findByText(FRESH_SIGN_IN)).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Allow' })).toBeDisabled();
    await user.click(view.getByRole('button', { name: 'Sign in again' }));
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith('http://localhost/oauth/consent?request_id=r1');
    });
    expect(fetchMock.mock.calls.some(([sent]) => urlOf(sent) === LOGOUT)).toBe(true);
    expect(sentBodies(fetchMock, DECISION)).toEqual([]);
  });

  it('still lets a fresh-sign-in request be denied', async () => {
    pending = { ...PENDING, prompt: ['login'] };
    decision = (): Response => json({ redirect_to: DENIED });
    const user = userEvent.setup();
    const view = renderAt({ request_id: 'r1' });
    await user.click(await view.findByRole('button', { name: 'Deny' }));
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(DENIED);
    });
  });
});
