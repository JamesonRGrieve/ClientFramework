// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// The agents in a chat, and seating another of the user's there: on a conversation's page, by the
// page slot the conversations package names (it can't reach agents itself: they depend on it).

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import Link from 'next/link.js';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { type PageSlotDefinition, useClient, writeProblem } from 'zephyrex';
import { SeatRow } from './AgentConversations';
import { type Agent, seatInConversation, useAgents, useConversationAgents } from './agentsApi';
import { agentPagePath } from './routes';

const NONE = '';

/**
 * An agent's name as listed, linked to its page; until the user's agents have loaded (or when they
 * could not be), only that it is an agent; once they have, that the user can no longer see it.
 */
function AgentName({ agentId, agents }: { agentId: string; agents: readonly Agent[] | undefined }): ReactElement {
  if (agents === undefined) {
    return <>An agent</>;
  }
  const agent = agents.find(({ id }) => id === agentId);
  return agent === undefined ? (
    <>An agent you can no longer see</>
  ) : (
    <Link href={agentPagePath(agentId)} className='underline'>
      {agent.name}
    </Link>
  );
}

/** The agents seated in conversation `conversationId`, and seating another of the user's agents there. */
export function ConversationAgents({ conversationId }: { conversationId: string }): ReactElement {
  const client = useClient();
  const ids = { agent: useId(), auto: useId() };
  const { data: loadedSeats, error: seatsError, mutate: retrySeats } = useConversationAgents(conversationId);
  const seats = loadedSeats ?? [];
  const { data: loadedAgents, error: agentsError, mutate: retryAgents } = useAgents();
  const agents = loadedAgents ?? [];
  const [chosen, setChosen] = useState(NONE);
  const [autoRespond, setAutoRespond] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const seated = new Set(seats.map(({ agent_id: id }) => id));

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (chosen === NONE) {
      setProblem('Choose an agent.');
      return;
    }
    const seating = (async (): Promise<void> => {
      await seatInConversation(client, chosen, conversationId, autoRespond);
      setChosen(NONE);
    })();
    void writeProblem(seating, 'The agent could not join this conversation.').then(setProblem);
  };

  return (
    <div className='grid gap-3'>
      {seatsError !== undefined && <LoadProblem what='the agents here' error={seatsError} onRetry={retrySeats} />}
      {agentsError !== undefined && <LoadProblem what='your agents' error={agentsError} onRetry={retryAgents} />}
      {/* The seats listed are those of agents the user may see: others may be here unseen. */}
      {seatsError === undefined && loadedSeats !== undefined && seats.length === 0 && (
        <p className='text-sm text-muted-foreground'>None of the agents you can see takes part in this conversation.</p>
      )}
      {seats.length > 0 && (
        <ul aria-label='Agents here' className='divide-y rounded-md border'>
          {seats.map((seat) => (
            <SeatRow
              key={seat.id}
              seat={seat}
              of={{ conversation_id: conversationId }}
              title={<AgentName agentId={seat.agent_id} agents={loadedAgents} />}
              leave='Remove'
            />
          ))}
        </ul>
      )}
      <form aria-label='Seat an agent here' className='grid gap-2' noValidate onSubmit={submit}>
        <div className='grid gap-1'>
          <Label htmlFor={ids.agent}>Add an agent</Label>
          <select
            id={ids.agent}
            className='rounded-md border bg-background px-2 py-2 text-sm'
            value={chosen}
            onChange={(event) => {
              setChosen(event.target.value);
              setProblem(null);
            }}
          >
            <option value={NONE}>Choose an agent…</option>
            {agents
              .filter(({ id }) => !seated.has(id))
              .map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
          </select>
        </div>
        <div className='flex items-center gap-2'>
          <input
            id={ids.auto}
            type='checkbox'
            checked={autoRespond}
            onChange={(event) => setAutoRespond(event.target.checked)}
          />
          <Label htmlFor={ids.auto}>It answers every message</Label>
        </div>
        <div>
          {/* Until the seats have loaded, an agent already here can't be told apart; until the agents have, there are none to pick. */}
          <Button type='submit' disabled={loadedSeats === undefined || loadedAgents === undefined}>
            Add
          </Button>
        </div>
      </form>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** The agents card on a conversation's page, which hands the slot `{ conversationId }`. */
export const ConversationAgentsSlot: PageSlotDefinition['component'] = ({ pageProps }) => {
  const conversationId = pageProps?.['conversationId'];
  if (typeof conversationId !== 'string') {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Agents</CardTitle>
        <CardDescription>The agents taking part here, and how each answers.</CardDescription>
      </CardHeader>
      <CardContent>
        <ConversationAgents conversationId={conversationId} />
      </CardContent>
    </Card>
  );
};
