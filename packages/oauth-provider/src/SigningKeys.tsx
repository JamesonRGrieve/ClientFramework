// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { ApiError, useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { rotateSigningKeys } from './clientsApi';

const HTTP_FORBIDDEN = 403;

/** Why a rotation failed, in plain words. */
function rotationProblem<E>(error: E): string {
  if (error instanceof ApiError && error.status === HTTP_FORBIDDEN) {
    return 'Only the operator rotates the signing keys.';
  }
  return error instanceof Error ? error.message : 'The keys could not be rotated.';
}

/**
 * The operator's (ROOT's) rotation of the ID-token signing keys: a new key signs from now on, and the
 * old one stays published until tokens it signed have expired. Shown only to ROOT; the server refuses
 * anyone else.
 */
export function SigningKeys(): ReactElement {
  const client = useClient();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [kids, setKids] = useState<readonly string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const rotate = (): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        setKids(await rotateSigningKeys(client));
      } catch (error) {
        setProblem(rotationProblem(error));
      } finally {
        setPending(false);
        setConfirming(false);
      }
    })();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>ID token signing keys</CardTitle>
        <CardDescription>
          Rotate after a suspected leak, or on your schedule. Apps that read the published keys keep working.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-3'>
        {confirming ? (
          <div role='alertdialog' aria-label='Rotate the signing keys?' className='grid gap-2 rounded-md border p-3 text-sm'>
            <p>A new key signs every ID token from now on. Apps that cache the keys pick it up when they next read them.</p>
            <div className='flex gap-2'>
              <Button size='sm' variant='destructive' disabled={pending} onClick={rotate}>
                Rotate the keys
              </Button>
              <Button size='sm' variant='outline' disabled={pending} onClick={() => setConfirming(false)}>
                Not now
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button type='button' variant='outline' onClick={() => setConfirming(true)}>
              Rotate signing keys
            </Button>
          </div>
        )}
        {kids !== null && (
          <div className='grid gap-1 text-sm'>
            <p>Rotated. The published keys are now:</p>
            <ul aria-label='Signing keys' className='list-disc pl-5 font-mono'>
              {kids.map((kid) => (
                <li key={kid} className='break-all'>
                  {kid}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ProblemText>{problem}</ProblemText>
      </CardContent>
    </Card>
  );
}
