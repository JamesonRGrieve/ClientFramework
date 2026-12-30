// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// The agent page's context sidebar (AGInterface#187): whose agents, the agent shown (choosing another
// opens its page), the rotation it thinks with, and what can be done with it, cloning it and saving
// it as a file among them. Loading one from a file is on the agents page.

import { ProblemText } from 'zephyrex/ui/problem-text';
import { type ReactElement, useState } from 'react';
import { GuardedConflict, RecordSidebar, writeProblem } from 'zephyrex';
import { AgentCopyFunctions } from './AgentCopies';
import { useAgent, useAgentActions, useAgents } from './agentsApi';
import { RotationPicker, useRotationName } from './RotationPicker';
import { AGENTS_PATH, agentPagePath } from './routes';

/** Where the agent page's details card is, for the sidebar to link to. */
export const AGENT_DETAILS_ANCHOR = 'details';

const ROTATION_LABEL = 'Thinks with';

/** The rotation the agent thinks with, saved as it is chosen, guarded by the agent as loaded. */
function AgentRotation({ agentId }: { agentId: string }): ReactElement | null {
  const { data: agent } = useAgent(agentId);
  const { update } = useAgentActions(agentId);
  const rotationName = useRotationName();
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<boolean>): void => {
    void writeProblem(writing, 'The rotation could not be changed.').then(setProblem);
  };
  if (agent === undefined || agent === null) {
    return null;
  }
  return (
    <div className='grid gap-2'>
      <RotationPicker
        value={agent.rotation_id ?? null}
        onChange={(rotationId) => settle(update.save(agent, { rotation_id: rotationId }))}
      />
      <GuardedConflict
        action={update}
        fields={[{ key: 'rotation_id', label: ROTATION_LABEL, format: ({ rotation_id: id }) => rotationName(id) }]}
        onResolve={settle}
      />
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** Choosing among the user's agents, the rotation of the one shown, and the agent functions. */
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
      settings={<AgentRotation agentId={agentId} />}
      functions={<AgentCopyFunctions agentId={agentId} />}
      actions={[
        { label: 'New agent', href: AGENTS_PATH, kind: 'create' },
        { label: 'Change or delete it', href: `#${AGENT_DETAILS_ANCHOR}`, kind: 'edit' },
        { label: 'All agents', href: AGENTS_PATH, kind: 'list' },
      ]}
    />
  );
}
