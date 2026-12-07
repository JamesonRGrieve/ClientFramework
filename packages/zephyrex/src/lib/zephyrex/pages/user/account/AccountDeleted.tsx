'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from '@jgrieve/forms/components/ui/button';
import type { ReactElement } from 'react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../../../../components/ui/card';
import type { Retained } from './useProfile';

/** An eraser's name as a reader would say it: `audit_log` is "Audit log". */
const categoryOf = (eraser: string): string => {
  const words = eraser.replaceAll(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The day a kept record goes, as the user reads dates. A time without a zone is UTC, as the server sends it. */
const dayOf = (until: string): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(/(?:z|[+-]\d\d:?\d\d)$/i.test(until) ? until : `${until}Z`),
  );

/**
 * The account is gone: what the server still keeps, and until when, as it says (nothing more is
 * known or told), then the way out. The session went with the account, so signing out ends it here.
 */
export function AccountDeleted({ retained, onSignOut }: { retained: Retained; onSignOut: () => void }): ReactElement {
  const kept = Object.entries(retained).toSorted(([a], [b]) => a.localeCompare(b));
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Your account is deleted</CardTitle>
        <CardDescription>
          {kept.length === 0 ? 'Nothing about you is kept.' : 'Some records are kept for a time before they are erased.'}
        </CardDescription>
      </CardHeader>
      {kept.length > 0 && (
        <CardContent>
          <ul aria-label='What is kept' className='divide-y rounded-md border text-sm'>
            {kept.map(([eraser, until]) => (
              <li key={eraser} className='flex flex-wrap justify-between gap-x-4 px-4 py-3'>
                <span className='font-medium'>{categoryOf(eraser)}</span>
                {until === 'forever' ? (
                  <span className='text-muted-foreground'>kept indefinitely</span>
                ) : (
                  <span className='text-muted-foreground'>
                    until <time dateTime={until}>{dayOf(until)}</time>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      )}
      <CardFooter>
        <Button onClick={onSignOut}>Sign out</Button>
      </CardFooter>
    </Card>
  );
}
