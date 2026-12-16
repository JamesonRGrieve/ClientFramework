'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { AuthCard, useAuthentication } from '@zephyrex/auth';
import { AuthApiError } from '@zephyrex/auth/lib/api';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { redeemVerification } from './verificationApi';

const TOKEN = 'token';
const HTTP_UNAUTHORIZED = 401;
const HTTP_CONFLICT = 409;

export const LINK_INCOMPLETE = 'This verify link is incomplete.';
export const LINK_SPENT = 'This verify link has expired or was already used. Send a new one from your account page.';
export const EMAIL_CHANGED =
  'Your account’s email address changed after this link was sent. Send a new link from your account page.';

const linkToken = (): string => new URLSearchParams(window.location.search).get(TOKEN) ?? '';

/** `href` as a same-origin path without its one-time token, its other query parameters and hash kept. */
function withoutToken(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(TOKEN);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Why a link did not verify the address, in words for the person who opened it. */
function problemOf<E>(error: E): string {
  if (error instanceof AuthApiError && error.status === HTTP_UNAUTHORIZED) {
    return LINK_SPENT;
  }
  if (error instanceof AuthApiError && error.status === HTTP_CONFLICT) {
    return EMAIL_CHANGED;
  }
  return error instanceof Error ? error.message : 'This verify link did not work.';
}

type Outcome = { kind: 'verified'; email: string } | { kind: 'failed'; problem: string };

/**
 * Where a verify link lands (`<authPath>/verify-email?token=…`; the server's
 * EMAIL_VERIFICATION_BASE_URL). The link is spent once, with or without a session, and the page says
 * whether the address is now verified.
 */
export function VerifyEmail(): ReactNode {
  const authConfig = useAuthentication();
  const [token] = useState(linkToken);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // A link is single-use; strict mode's second effect run must not spend it again.
  const redeemed = useRef(false);

  useEffect(() => {
    // Once read, the token leaves the address bar (and so history, screenshots and onlookers).
    if (new URLSearchParams(window.location.search).has(TOKEN)) {
      window.history.replaceState(window.history.state, '', withoutToken(window.location.href));
    }
    if (redeemed.current || token === '') {
      return;
    }
    redeemed.current = true;
    void (async (): Promise<void> => {
      try {
        setOutcome({ kind: 'verified', email: (await redeemVerification(authConfig.authServer, token)).email });
      } catch (error) {
        setOutcome({ kind: 'failed', problem: problemOf(error) });
      }
    })();
  }, [authConfig.authServer, token]);

  const account = `${authConfig.authPath}${authConfig.manage.path}`;
  const problem = token === '' ? LINK_INCOMPLETE : outcome?.kind === 'failed' ? outcome.problem : null;
  if (problem !== null) {
    return (
      <AuthCard title='Verify your email' description=''>
        <div className='flex flex-col gap-4'>
          <p role='alert' className='text-sm text-destructive'>
            {problem}
          </p>
          <a href={account} className='text-sm underline'>
            Go to your account
          </a>
        </div>
      </AuthCard>
    );
  }
  if (outcome?.kind === 'verified') {
    return (
      <AuthCard title='Email verified' description=''>
        <div className='flex flex-col gap-4'>
          <p role='status' className='text-sm [overflow-wrap:anywhere]'>
            {outcome.email} is verified as your email address.
          </p>
          <a href={account} className='text-sm underline'>
            Go to your account
          </a>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard title='Verify your email' description='Checking your verify link…'>
      <p role='status' className='text-sm text-muted-foreground'>
        One moment.
      </p>
    </AuthCard>
  );
}
