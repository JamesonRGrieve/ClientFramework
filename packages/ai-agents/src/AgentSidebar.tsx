// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// The agent page's context sidebar (AGInterface#187): whose agents, the agent shown (choosing another
// opens its page), and what can be done with it. Cloning, importing and exporting an agent wait on
// the server: it has no contract for them yet.

import type { ReactElement } from 'react';
import { RecordSidebar } from 'zephyrex';
import { useAgents } from './agentsApi';
import { AGENTS_PATH, agentPagePath } from './routes';

/** Where the agent page's details card is, for the sidebar to link to. */
export const AGENT_DETAILS_ANCHOR = 'details';

/** Choosing among the user's agents, and the agent functions. */
export function AgentSidebar({ agentId }: { agentId: string }): ReactElement {
  const { data: agents, error, mutate } = useAgents();
  return (
    <RecordSidebar
      noun='Agent'
      plural='agents'
      records={agents}
      error={error}
      onRetry={mutate}
      currentId={agentId}
      hrefOf={agentPagePath}
      actions={[
        { label: 'New agent', href: AGENTS_PATH, kind: 'create' },
        { label: 'Change or delete it', href: `#${AGENT_DETAILS_ANCHOR}`, kind: 'edit' },
        { label: 'All agents', href: AGENTS_PATH, kind: 'list' },
      ]}
    />
  );
}
