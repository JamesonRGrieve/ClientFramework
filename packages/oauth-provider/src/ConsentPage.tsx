'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useId, useState } from 'react';
import { useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  decide,
  describeScope,
  isClosedRequest,
  needsFreshSignIn,
  OPENID_SCOPE,
  type PendingAuthorization,
  redirectHost,
  usePendingAuthorization,
} from './oauthProviderApi';

/** Where the consent page is mounted unless the app says otherwise; the server's OAUTH_PROVIDER_CONSENT_URL points here. */
export const CONSENT_PATH = '/oauth/consent';
/** The query parameter the server sends the request's id in. */
export const REQUEST_ID_PARAM = 'request_id';

const LOGOUT_ENDPOINT = '/v1/user/logout';

/** Said when the request is unknown, expired, already answered, or its app is gone. */
export const REQUEST_CLOSED = 'This request is no longer open. Go back to the app and start again.';
/** Said when the app asks for a fresh sign-in before it may be approved. */
export const FRESH_SIGN_IN =
  'This app asks you to sign in again before you allow it. Sign in again, and you will come back here.';

function Closed(): ReactElement {
  return (
    <Card className='mx-auto max-w-lg'>
      <CardHeader>
        <CardTitle>Nothing to approve</CardTitle>
        <CardDescription>{REQUEST_CLOSED}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function ScopeChoice({
  scope,
  granted,
  kept,
  locked,
  onToggle,
}: {
  scope: string;
  granted: boolean;
  kept: boolean;
  locked: boolean;
  onToggle: () => void;
}): ReactElement {
  const id = useId();
  return (
    <li className='flex items-start gap-2'>
      <input id={id} type='checkbox' className='mt-1' checked={kept} disabled={locked} onChange={onToggle} />
      <label htmlFor={id} className='text-sm'>
        {describeScope(scope)}
        {granted && <span className='text-muted-foreground'> (you allowed this before)</span>}
      </label>
    </li>
  );
}

function PendingRequest({ pending }: { pending: PendingAuthorization }): ReactElement {
  const client = useClient();
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set(pending.scopes));
  const [sending, setSending] = useState(false);
  const [answeredElsewhere, setAnsweredElsewhere] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fresh = needsFreshSignIn(pending);
  const host = redirectHost(pending.redirect_uri);

  // The one scope left can't be unticked: the server takes a non-empty subset. openid names the
  // account, and an app that asked for it can't work without it.
  const locked = (scope: string): boolean => scope === OPENID_SCOPE || (kept.size === 1 && kept.has(scope));
  const toggle = (scope: string): void => {
    setKept((before) => {
      const next = new Set(before);
      if (next.has(scope)) {
        next.delete(scope);
      } else {
        next.add(scope);
      }
      return next;
    });
  };

  const send = (approve: boolean): void => {
    setSending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        const target = await decide(
          client,
          pending.request_id,
          approve ? { approve, scopes: pending.scopes.filter((scope) => kept.has(scope)) } : { approve },
        );
        // Exactly as the server answers: its redirect URI, matched to the app's registration.
        window.location.assign(target);
      } catch (error) {
        setSending(false);
        if (isClosedRequest(error)) {
          setAnsweredElsewhere(true);
          return;
        }
        setProblem(error instanceof Error ? error.message : 'Your answer could not be sent. Try again.');
      }
    })();
  };

  // Ends this session and opens the page again: the sign-in it now needs brings the user back here.
  const signInAgain = (): void => {
    setSending(true);
    void (async (): Promise<void> => {
      try {
        await client.post(LOGOUT_ENDPOINT, {});
      } finally {
        window.location.assign(window.location.href);
      }
    })();
  };

  if (answeredElsewhere) {
    return <Closed />;
  }
  return (
    <Card className='mx-auto max-w-lg'>
      <CardHeader>
        <CardTitle>{pending.client_name} wants to use your account</CardTitle>
        <CardDescription>
          If you allow it, you will be sent back to <strong>{host}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        <div className='grid gap-2'>
          <p className='text-sm font-medium'>It will be able to:</p>
          <ul aria-label='What the app asks for' className='grid gap-2'>
            {pending.scopes.map((scope) => (
              <ScopeChoice
                key={scope}
                scope={scope}
                granted={pending.granted_scopes.includes(scope)}
                kept={kept.has(scope)}
                locked={sending || fresh || locked(scope)}
                onToggle={() => toggle(scope)}
              />
            ))}
          </ul>
        </div>
        {fresh && (
          <div role='status' className='grid gap-2 rounded-md border p-3'>
            <p className='text-sm'>{FRESH_SIGN_IN}</p>
            <Button size='sm' variant='outline' disabled={sending} onClick={signInAgain}>
              Sign in again
            </Button>
          </div>
        )}
        <p className='text-sm text-muted-foreground'>
          This request expires at {new Date(pending.expires_at).toLocaleTimeString()}. You can take this access back at any
          time from your account page.
        </p>
        <ProblemText>{problem}</ProblemText>
      </CardContent>
      <CardFooter className='flex justify-end gap-2'>
        <Button variant='outline' disabled={sending} onClick={() => send(false)}>
          Deny
        </Button>
        <Button disabled={sending || fresh} onClick={() => send(true)}>
          Allow
        </Button>
      </CardFooter>
    </Card>
  );
}

/**
 * The consent page: an app's request to use the signed-in user's account (oauth_provider), with
 * what it asks for, to approve or deny. The server sends the browser here with `request_id` in the
 * query; once decided, the page sends the browser where the server says.
 */
export function ConsentPage({ searchParams }: { searchParams: Record<string, string | undefined> }): ReactElement {
  const requestId = searchParams[REQUEST_ID_PARAM] ?? null;
  const pending = usePendingAuthorization(requestId);
  if (requestId === null || pending.data === null) {
    return <Closed />;
  }
  if (pending.error !== undefined) {
    return <LoadProblem what='this request' error={pending.error} onRetry={pending.mutate} />;
  }
  if (pending.data === undefined) {
    return (
      <p role='status' className='text-center text-sm text-muted-foreground'>
        Loading the request…
      </p>
    );
  }
  return <PendingRequest pending={pending.data} />;
}
