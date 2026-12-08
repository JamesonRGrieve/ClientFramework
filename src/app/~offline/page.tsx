// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JSX } from 'react';

export const dynamic = 'force-static';

/**
 * What a navigation shows when the network is down. The service worker sends no page from a cache
 * (a page's server render holds the signed-in user's data), so it answers with this one, precached
 * at build (next.config.js) and the same for everyone.
 */
export default function Offline(): JSX.Element {
  return (
    <main className='mx-auto max-w-md p-8 text-center'>
      <h1 className='text-xl font-semibold'>You are offline</h1>
      <p className='mt-2 text-sm text-muted-foreground'>This page needs a connection. Reconnect, then reload to carry on.</p>
    </main>
  );
}
