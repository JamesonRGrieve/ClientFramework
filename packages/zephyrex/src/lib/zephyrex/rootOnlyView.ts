// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { createElement, type JSX } from 'react';
import { LoadProblem } from '../../components/ui/load-problem';
import { ApiError } from './client';

const FORBIDDEN = 403;

/** A root-only view's data once it has loaded, or what to show in its place until then. */
export type RootOnlyView<T> = { data: T; fallback: null } | { data: undefined; fallback: JSX.Element };

const note = (text: string): JSX.Element => createElement('p', { className: 'p-4 text-sm text-muted-foreground' }, text);

/**
 * Why the server refused (it's root only), that loading failed (with the way to try again), or that
 * it is still loading; or the data, once there is some. `subject` completes "view …" and names what
 * did not load, e.g. "provider status". Pass the read's `mutate` so a failure can be tried again.
 */
export function rootOnlyView<T>(
  { data, error, mutate }: { data: T | undefined; error: Error | undefined; mutate?: () => Promise<unknown> },
  subject: string,
): RootOnlyView<T> {
  if (error instanceof ApiError && error.status === FORBIDDEN) {
    return { data: undefined, fallback: note(`Only the root user can view ${subject}.`) };
  }
  if (error !== undefined) {
    return {
      data: undefined,
      fallback: createElement(LoadProblem, { what: subject, error, onRetry: mutate, className: 'm-4 w-auto' }),
    };
  }
  if (data === undefined) {
    return { data: undefined, fallback: note('Loading…') };
  }
  return { data, fallback: null };
}
