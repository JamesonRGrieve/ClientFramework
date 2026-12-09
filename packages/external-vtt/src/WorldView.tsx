// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactElement, ReactNode } from 'react';
import type { EventStreamStatus } from 'zephyrex';

export const REVOKED_TEXT = 'You are no longer at this table. Ask its game master to add you to the campaign again.';

/** What the stream's status says to the user, or nothing when there is nothing to say. */
const STATUS_TEXT: Readonly<Record<EventStreamStatus, string | null>> = {
  off: null,
  connecting: 'Connecting to the table…',
  live: 'Live',
  retrying: 'The table can’t be reached. Trying again…',
  ended: null,
};

/**
 * A view of a Foundry world while its changes are followed: `children` with a line saying whether
 * they are live, or, once the user's access was revoked, only the end of it.
 */
export function WorldView({
  status,
  revoked,
  children,
}: {
  status: EventStreamStatus;
  revoked: boolean;
  children: ReactNode;
}): ReactElement {
  if (revoked) {
    return (
      <p role='status' className='text-sm'>
        {REVOKED_TEXT}
      </p>
    );
  }
  const text = STATUS_TEXT[status];
  return (
    <div className='grid gap-2'>
      <p role='status' className='text-xs text-muted-foreground'>
        {text}
      </p>
      {children}
    </div>
  );
}
