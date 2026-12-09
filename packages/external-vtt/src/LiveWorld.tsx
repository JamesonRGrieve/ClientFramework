// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { ReactElement, ReactNode } from 'react';
import { useWorldEvents, type WorldEventsOptions } from './worldEvents';
import { WorldView } from './WorldView';

export interface LiveWorldProps extends Omit<WorldEventsOptions, 'enabled'> {
  /** The Foundry world, as the server's provider instance names it. */
  worldId: string;
  /** The view of the world's documents, whose reads are asked again as they change. */
  children: ReactNode;
}

/**
 * Shows `children` while following the world's live changes: the cached reads naming a changed
 * document are asked again, and the view ends when the user is no longer a member of its campaign.
 */
export function LiveWorld({ worldId, children, onNotice, onResync }: LiveWorldProps): ReactElement {
  const { status, revoked } = useWorldEvents(worldId, { onNotice, onResync });
  return (
    <WorldView status={status} revoked={revoked}>
      {children}
    </WorldView>
  );
}
