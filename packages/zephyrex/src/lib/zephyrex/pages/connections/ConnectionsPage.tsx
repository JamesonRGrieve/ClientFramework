// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactElement } from 'react';
import { SidebarPage } from '../../../../components/appwrapper/src/SidebarPage';
import { PageWithSlots } from '../../PageSlots';
import { Connections } from './Connections';

/** The page slot name extensions add to the connections page under. */
export const CONNECTIONS_PAGE = 'connections';

/** Where the page is mounted. */
export const CONNECTIONS_PATH = '/connections';

/**
 * The services the app connects to: extensions and providers, the user's provider instances, and
 * their rotations. Mount as `app/connections/page.tsx`.
 */
export function ConnectionsPage(): ReactElement {
  return (
    // A top-level page: the bar stays empty, and the page's one h1 names it.
    <SidebarPage title=''>
      <PageWithSlots name={CONNECTIONS_PAGE}>
        <h1 className='px-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl'>Connections</h1>
        <div className='px-4'>
          <Connections />
        </div>
      </PageWithSlots>
    </SidebarPage>
  );
}
