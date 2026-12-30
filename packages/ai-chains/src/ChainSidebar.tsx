// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// The chain page's context sidebar (AGInterface#186): whose chains, the chain shown (choosing another
// opens its page), and what can be done with it.

import type { ReactElement } from 'react';
import { RecordSidebar } from 'zephyrex';
import { useChains } from './chainsApi';
import { CHAINS_PATH, chainPagePath } from './routes';

/** Where the chain page's details card is, for the sidebar to link to. */
export const CHAIN_DETAILS_ANCHOR = 'details';

/** Choosing among the user's chains, and the chain functions. */
export function ChainSidebar({ chainId }: { chainId: string }): ReactElement {
  const { data: chains, error, mutate } = useChains();
  return (
    <RecordSidebar
      noun='Chain'
      plural='chains'
      records={chains}
      error={error}
      onRetry={mutate}
      currentId={chainId}
      hrefOf={chainPagePath}
      actions={[
        { label: 'New chain', href: CHAINS_PATH, kind: 'create' },
        { label: 'Change or delete it', href: `#${CHAIN_DETAILS_ANCHOR}`, kind: 'edit' },
        { label: 'All chains', href: CHAINS_PATH, kind: 'list' },
      ]}
    />
  );
}
