// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 300;

type Phase<T> =
  | { kind: 'waiting' }
  | { kind: 'searching'; query: string }
  | { kind: 'found'; query: string; results: readonly T[] }
  | { kind: 'failed'; query: string; error: Error };

/**
 * A search box that asks as the person types: once the query has `minLength` characters (2) and
 * typing has paused for `debounceMs` (300 ms), it calls `search` with the query and an AbortSignal,
 * and a newer query aborts the older request, so a slow answer never replaces a newer one. The
 * caller renders the results (`children`), so a watch list can show posters and a people search
 * names; the box says when it is searching, found nothing, or failed.
 */
export function TypeAhead<T>({
  label,
  search,
  children,
  placeholder,
  minLength = MIN_LENGTH,
  debounceMs = DEBOUNCE_MS,
  className,
}: {
  /** The box's label, shown above it. */
  label: string;
  /** Asks for the matches; pass `signal` on to fetch so a stale request is cancelled. */
  search: (query: string, signal: AbortSignal) => Promise<readonly T[]>;
  /** The matches, as the caller shows them; called only when there are some. */
  children: (results: readonly T[], query: string) => ReactNode;
  placeholder?: string | undefined;
  minLength?: number;
  debounceMs?: number;
  className?: string | undefined;
}): ReactElement {
  const inputId = useId();
  const statusId = useId();
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState<Phase<T>>({ kind: 'waiting' });
  // The newest search, so a caller's inline function doesn't restart the wait on every render.
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  }, [search]);

  const trimmed = query.trim();
  const asking = trimmed.length >= minLength;
  useEffect(() => {
    if (!asking) {
      return undefined;
    }
    const controller = new AbortController();
    const ask = async (): Promise<void> => {
      setPhase({ kind: 'searching', query: trimmed });
      try {
        const results = await searchRef.current(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setPhase({ kind: 'found', query: trimmed, results });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setPhase({ kind: 'failed', query: trimmed, error: error instanceof Error ? error : new Error(String(error)) });
        }
      }
    };
    const timer = setTimeout(() => {
      void ask();
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asking, trimmed, debounceMs]);

  const shown: Phase<T> = asking ? phase : { kind: 'waiting' };
  let status = '';
  if (shown.kind === 'searching') {
    status = 'Searching…';
  } else if (shown.kind === 'found' && shown.results.length === 0) {
    status = `Nothing matches “${shown.query}”.`;
  }
  return (
    <div className={cn('grid gap-2', className)}>
      <label htmlFor={inputId} className='text-sm font-medium'>
        {label}
      </label>
      <Input
        id={inputId}
        type='search'
        autoComplete='off'
        value={query}
        placeholder={placeholder}
        aria-describedby={statusId}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p id={statusId} aria-live='polite' className='text-sm text-muted-foreground empty:hidden'>
        {status}
      </p>
      {shown.kind === 'failed' && (
        <p role='alert' className='text-sm text-destructive'>
          The search failed: {shown.error.message}
        </p>
      )}
      {shown.kind === 'found' && shown.results.length > 0 && children(shown.results, shown.query)}
    </div>
  );
}
