// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { ReactElement } from 'react';
import { useReplying } from './replyingApi';

/**
 * Says, while it is so, that agents are writing replies in the conversation. Always in the page, so a
 * screen reader hears it change; empty when nobody is writing. Agents aren't named: the reader may
 * not be allowed to see an agent, and a reply may end without a message.
 */
export function Replying({ conversationId }: { conversationId: string }): ReactElement {
  const { data: replying = [] } = useReplying(conversationId);
  const writing = new Set(replying.map(({ agent_id: agent }) => agent)).size;
  let text = '';
  if (writing === 1) {
    text = 'An agent is writing a reply…';
  } else if (writing > 1) {
    text = `${String(writing)} agents are writing replies…`;
  }
  return (
    <p role='status' aria-live='polite' className='min-h-5 text-sm italic text-muted-foreground'>
      {text}
    </p>
  );
}
