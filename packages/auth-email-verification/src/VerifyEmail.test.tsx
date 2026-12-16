// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RenderResult } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithAuthentication, TEST_AUTH_SERVER as SERVER } from 'zephyrex/testing';
import { EMAIL_CHANGED, LINK_INCOMPLETE, LINK_SPENT, VerifyEmail } from './VerifyEmail';

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;
const ACCOUNT = 'Go to your account';
const ADA = 'ada@example.test';

// Under StrictMode, so the effect runs twice as it does in development: the link is spent once.
const renderAt = (search: string): RenderResult => {
  window.history.replaceState(null, '', `/user/verify-email${search}`);
  return renderWithAuthentication(
    <StrictMode>
      <VerifyEmail />
    </StrictMode>,
  );
};

const serve = (status: number, body: object): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn(async () => Promise.resolve(new Response(JSON.stringify(body), { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('VerifyEmail', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('spends the link once, takes its token out of the address bar, and says the address is verified', async () => {
    const fetchMock = serve(HTTP_OK, { verified: true, email: ADA });
    const view = renderAt('?token=link-1');
    expect(await view.findByText('ada@example.test is verified as your email address.')).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER}/v1/auth/email-verification/redeem`,
      expect.objectContaining({ method: 'POST', body: '{"token":"link-1"}' }),
    );
    expect(view.getByRole('link', { name: ACCOUNT })).toHaveAttribute('href', '/user/manage');
  });

  it('keeps the address bar’s other parameters when it takes the token out', async () => {
    serve(HTTP_OK, { verified: true, email: ADA });
    const view = renderAt('?from=mail&token=link-1');
    expect(await view.findByText(/is verified/u)).toBeInTheDocument();
    expect(window.location.search).toBe('?from=mail');
  });

  it('reads a token the link carries in its fragment, and takes it out of the address bar', async () => {
    const fetchMock = serve(HTTP_OK, { verified: true, email: ADA });
    const view = renderAt('?from=mail#token=link-2');
    expect(await view.findByText(/is verified/u)).toBeInTheDocument();
    expect(`${window.location.search}${window.location.hash}`).toBe('?from=mail');
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER}/v1/auth/email-verification/redeem`,
      expect.objectContaining({ body: '{"token":"link-2"}' }),
    );
  });

  it('says a link expired or used already can be sent again from the account page', async () => {
    serve(HTTP_UNAUTHORIZED, { detail: 'Invalid or expired verify link' });
    const view = renderAt('?token=spent');
    expect(await view.findByRole('alert')).toHaveTextContent(LINK_SPENT);
    expect(view.getByRole('link', { name: ACCOUNT })).toBeInTheDocument();
  });

  it('says so when the account’s address changed after the link was sent', async () => {
    serve(HTTP_CONFLICT, { detail: "The account's email has changed since this link was sent" });
    const view = renderAt('?token=old-address');
    expect(await view.findByRole('alert')).toHaveTextContent(EMAIL_CHANGED);
  });

  it('shows any other refusal in the server’s words', async () => {
    serve(HTTP_SERVER_ERROR, { detail: 'The database is down' });
    const view = renderAt('?token=link-1');
    expect(await view.findByRole('alert')).toHaveTextContent('The database is down');
  });

  it('asks nothing for a link without its token', () => {
    const fetchMock = serve(HTTP_OK, {});
    const view = renderAt('');
    expect(view.getByRole('alert')).toHaveTextContent(LINK_INCOMPLETE);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
