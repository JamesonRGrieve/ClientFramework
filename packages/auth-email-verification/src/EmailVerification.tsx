'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { RateLimitError, useClient, useUser } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { sendVerification } from './verificationApi';

export const TOO_MANY_LINKS = 'Too many verify links were sent to you. Try again later.';
const SEND_FAILURE = 'The verify link could not be sent.';

/**
 * The account page's email section: whether the account's address is verified, and, while it is
 * not, a button that emails a link to prove it. Changing the address makes it unverified again.
 */
export function EmailVerification(): ReactElement {
  const client = useClient();
  const { data: user, error, mutate } = useUser();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = (): void => {
    setBusy(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        if ((await sendVerification(client)) === 'sent') {
          setSent(true);
        } else {
          // Proved already (another tab, a magic link): show it as it is now.
          await mutate();
        }
      } catch (failure) {
        setProblem(
          failure instanceof RateLimitError ? TOO_MANY_LINKS : failure instanceof Error ? failure.message : SEND_FAILURE,
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email address</CardTitle>
        <CardDescription>The address your account’s emails go to, and whether it is proved yours.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-3'>
        {error !== undefined && <LoadProblem what='your account' error={error} onRetry={async () => mutate()} />}
        {error === undefined && user === undefined && (
          <p role='status' className='text-sm text-muted-foreground'>
            Loading your account…
          </p>
        )}
        {user !== undefined &&
          (user.email_verified === true ? (
            <p className='text-sm [overflow-wrap:anywhere]'>{user.email} is verified.</p>
          ) : (
            <>
              <p className='text-sm [overflow-wrap:anywhere]'>{user.email} is not verified yet.</p>
              {sent ? (
                <p role='status' className='text-sm'>
                  A verify link is on its way to {user.email}. It works once; open it to finish.
                </p>
              ) : (
                <Button type='button' className='w-fit' disabled={busy} onClick={send}>
                  Send a verify link
                </Button>
              )}
              <ProblemText>{problem}</ProblemText>
            </>
          ))}
      </CardContent>
    </Card>
  );
}
