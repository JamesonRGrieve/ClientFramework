// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { AlertCircle } from 'lucide-react';
import type { ReactElement } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { RetryRing } from '@/components/ui/retry-ring';
import { cn } from '@/lib/utils';
import { retryIntervalFor, useRetryCountdown } from '@/lib/zephyrex/useRetryCountdown';

const NO_RETRY = async (): Promise<void> => Promise.resolve();

const CLIENT_ERROR_FIRST = 400;
const SERVER_ERROR_FIRST = 500;
const REQUEST_TIMEOUT = 408;
const TOO_MANY_REQUESTS = 429;
/** The 4xx answers that do pass: the request timed out (408), or came too soon (429). */
const PASSING_CLIENT_ERRORS: ReadonlySet<number> = new Set([REQUEST_TIMEOUT, TOO_MANY_REQUESTS]);

/**
 * Whether the error is an answer that waiting will not change: a 4xx other than 408 or 429 (a 403
 * or a 404 is the same in 10 s). Any error carrying a numeric `status` counts, so both ApiErrors do.
 */
function isLasting(error: Error | undefined): boolean {
  if (error === undefined || !('status' in error) || typeof error.status !== 'number') {
    return false;
  }
  const { status } = error;
  return status >= CLIENT_ERROR_FIRST && status < SERVER_ERROR_FIRST && !PASSING_CLIENT_ERRORS.has(status);
}

/**
 * Something a page needed did not load: what it was in plain words, the server's reason under it,
 * and a way to try again in place. With `onRetry` it also tries again by itself every 10 s, or the
 * server's Retry-After when longer, the
 * button's ring emptying as the count runs (a server that is booting comes back on its own). It does
 * not when the error is a 4xx answer other than 408 or 429: a refusal or a missing thing stays so, and
 * the button is left for whoever has changed something.
 */
export function LoadProblem({
  what,
  error,
  onRetry,
  autoRetry = true,
  className,
}: {
  /** What did not load, as a sentence would name it: "your gift list". */
  what: string;
  error?: Error | undefined;
  /** Loads it again (an SWR `mutate`); without it, no button. */
  onRetry?: (() => Promise<unknown>) | undefined;
  /** false: only the button tries again, never the clock (as for a lasting 4xx, without asking). */
  autoRetry?: boolean;
  /** Adds to the alert's own classes, or overrides them: a page's padding or margin. */
  className?: string | undefined;
}): ReactElement {
  const clock = autoRetry && !isLasting(error);
  const { secondsLeft, totalSeconds, retrying, retryNow } = useRetryCountdown(onRetry ?? NO_RETRY, {
    enabled: onRetry !== undefined && clock,
    intervalMs: retryIntervalFor(error),
  });
  return (
    <Alert variant='destructive' className={cn('flex items-start gap-3', className)}>
      <span aria-hidden='true' className='mt-0.5 shrink-0'>
        <AlertCircle className='size-4' />
      </span>
      <div className='grid min-w-0 flex-1 gap-1'>
        <AlertTitle className='mb-0'>{`${what.charAt(0).toUpperCase()}${what.slice(1)} could not be loaded.`}</AlertTitle>
        {error !== undefined && (
          <AlertDescription className='text-muted-foreground [overflow-wrap:anywhere]'>{error.message}</AlertDescription>
        )}
        {onRetry !== undefined && clock && (
          <p className='text-xs text-muted-foreground'>
            {/* The count is shown, not announced each second; the live line says when a try starts. */}
            <span aria-hidden='true'>{retrying ? 'Trying again…' : `Trying again in ${String(secondsLeft)} s…`}</span>
            <span className='sr-only' aria-live='polite'>
              {retrying ? 'Trying again.' : `It will try again every ${String(totalSeconds)} seconds.`}
            </span>
          </p>
        )}
      </div>
      {onRetry !== undefined && (
        <Button
          type='button'
          size='sm'
          variant='outline'
          className='shrink-0 text-foreground'
          disabled={retrying}
          onClick={retryNow}
        >
          <RetryRing
            secondsLeft={clock ? secondsLeft : totalSeconds}
            totalSeconds={totalSeconds}
            retrying={retrying}
            className='size-3.5'
          />
          Try again
        </Button>
      )}
    </Alert>
  );
}
