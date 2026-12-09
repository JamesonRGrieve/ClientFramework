// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, type ReactNode, useState } from 'react';
import { type PageSource, useProviderPage } from './tuningApi';

export interface PagedProps<T> {
  /** Where the pages are read. */
  source: PageSource<T>;
  /** Where the next page starts: the row's id. */
  cursorOf: (row: T) => string | null | undefined;
  render: (row: T) => ReactNode;
  /** The list's name, as a screen reader reads it. */
  label: string;
  /** What is read, for the problem said when it fails ("the events"). */
  what: string;
  /** Said when there is nothing on the first page. */
  empty: string;
  after?: string | null;
}

/**
 * A provider's list, a page at a time: each page shows its rows and, when the provider has more,
 * a button that shows the next page below it. Earlier pages stay as they were read.
 */
export function Paged<T>({
  source,
  cursorOf,
  render,
  label,
  what,
  empty,
  after = null,
}: PagedProps<T>): ReactElement | null {
  const { data, error, isLoading, mutate } = useProviderPage(source, after);
  const [more, setMore] = useState(false);

  if (error !== undefined) {
    return <LoadProblem what={what} error={error} onRetry={mutate} />;
  }
  const rows = data?.data ?? [];
  if (rows.length === 0) {
    return after === null ? <ListStatus loading={isLoading}>{empty}</ListStatus> : null;
  }
  const last = rows.at(-1);
  const cursor = last === undefined ? null : cursorOf(last);
  return (
    <div className='grid gap-2'>
      <ul aria-label={after === null ? label : undefined} className='divide-y rounded-md border'>
        {rows.map((row, index) => (
          <li key={cursorOf(row) ?? String(index)} className='px-4 py-2 text-sm'>
            {render(row)}
          </li>
        ))}
      </ul>
      {more && typeof cursor === 'string' ? (
        <Paged source={source} cursorOf={cursorOf} render={render} label={label} what={what} empty={empty} after={cursor} />
      ) : (
        data?.has_more === true &&
        typeof cursor === 'string' && (
          <div>
            <Button type='button' variant='outline' size='sm' onClick={() => setMore(true)}>
              Show more
            </Button>
          </div>
        )
      )}
    </div>
  );
}
