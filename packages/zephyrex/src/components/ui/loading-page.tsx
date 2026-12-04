// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { PageHeader } from './page-header';
import { SkeletonRows } from './skeleton';

/**
 * An app page while what it needs is still loading: its own header already in place, so nothing
 * jumps when the content arrives, over placeholder rows announced as loading.
 */
export function LoadingPage({
  title,
  description,
  rows = 4,
}: {
  title: string;
  description?: ReactNode;
  rows?: number;
}): ReactNode {
  return (
    <div className='grid gap-6'>
      <PageHeader title={title} {...(description === undefined ? {} : { description })} />
      <SkeletonRows rows={rows} label={`Loading ${title.toLowerCase()}`} />
    </div>
  );
}
