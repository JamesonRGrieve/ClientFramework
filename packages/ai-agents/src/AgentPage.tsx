// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { PageHeader } from 'zephyrex/ui/page-header';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { AgentMemories } from '@zephyrex/ai-memories';
import Link from 'next/link.js';
import type { ReactElement, ReactNode } from 'react';
import { PageWithSlots, useClient } from 'zephyrex';
import { AccessDenials } from 'zephyrex/pages/access';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { AgentAbilities } from './AgentAbilities';
import { AgentAccounts } from './AgentAccounts';
import { AgentConversations } from './AgentConversations';
import { AgentDetails } from './AgentDetails';
import { AgentKeys } from './AgentKeys';
import { AgentModels } from './AgentModels';
import { AGENT_DETAILS_ANCHOR, AgentSidebar } from './AgentSidebar';
import { linkContextPrompt, useAgent, useAgentContextPromptActions, useAgentContextPrompts } from './agentsApi';
import { PromptLinks } from './PromptLinks';
import { AGENT_PAGE, AGENTS_PATH } from './routes';
import { ShortTermMemory } from './ShortTermMemory';
import { TakeTurn } from './TakeTurn';
import { Triggers } from './Triggers';
import { Turns } from './Turns';

/** A titled card on the agent's page. */
function Section({
  title,
  description,
  id,
  children,
}: {
  title: string;
  description?: string;
  /** Its anchor on the page, for a link to it. */
  id?: string;
  children: ReactNode;
}): ReactElement {
  return (
    <Card id={id}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description !== undefined && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** The prompts put into each of the agent's turns. */
function AgentContext({ agentId }: { agentId: string }): ReactElement {
  const client = useClient();
  const links = useAgentContextPrompts(agentId);
  const { remove } = useAgentContextPromptActions(agentId);
  return (
    <PromptLinks
      links={links}
      unlink={remove}
      link={async (promptId) => {
        await linkContextPrompt(client, agentId, promptId);
      }}
    />
  );
}

/** One agent: running it, what it did, what fires it, what it may use, what it knows, and where it talks. */
export function AgentPage({ params }: { params: Record<string, string> }): ReactElement {
  const agentId = params['agentId'] ?? '';
  const { data: agent, error, isLoading, mutate } = useAgent(agentId);

  if (error !== undefined) {
    return <LoadProblem className='m-4' what='the agent' error={error} onRetry={mutate} />;
  }
  if (agent === undefined || agent === null) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {isLoading ? 'Loading…' : 'This agent does not exist or is not yours to see.'}{' '}
        <Link href={AGENTS_PATH} className='underline'>
          Back to your agents
        </Link>
      </p>
    );
  }

  return (
    <PageWithSlots
      name={AGENT_PAGE}
      pageProps={{ agentId: agent.id }}
      sidebar={<AgentSidebar agentId={agent.id} />}
      sidebarTitle='Agent management'
    >
      <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
        <PageHeader title={agent.name} back={{ href: AGENTS_PATH, label: 'Agents' }} />
        <Section title='Run it'>
          <TakeTurn agentId={agent.id} />
        </Section>
        <Section title='Turns' description='What it was asked, how it went, and what it did.'>
          <Turns agentId={agent.id} />
        </Section>
        <Section title='Triggers' description='What makes it take a turn by itself.'>
          <Triggers agentId={agent.id} />
        </Section>
        <Section title='Keys' description='Let a program ask this agent, and only this agent, as you.'>
          <AgentKeys agentId={agent.id} />
        </Section>
        <Section title='Accounts' description='The outside accounts it uses: Google, Microsoft and the like.'>
          <AgentAccounts agentId={agent.id} ownerId={agent.user_id ?? null} />
        </Section>
        <Section title='Kept out' description='Who may not reach it, whatever they are granted.'>
          <AccessDenials resourceType='agents' resourceId={agent.id} />
        </Section>
        <Section title='Models' description='What it thinks on: pinned, or off for this agent alone.'>
          <AgentModels agentId={agent.id} rotationId={agent.rotation_id} />
        </Section>
        <Section title='Abilities' description='It may use only what is ticked here.'>
          <AgentAbilities agentId={agent.id} imported={agent.imported} />
        </Section>
        <Section title='Context' description='Prompts put into every one of its turns, in this order.'>
          <AgentContext agentId={agent.id} />
        </Section>
        <Section title='Working memory' description='Kept short and put into every turn.'>
          <ShortTermMemory agentId={agent.id} />
        </Section>
        <Section title='Long-term memory' description='Kept for good and recalled when related.'>
          <AgentMemories agentId={agent.id} />
        </Section>
        <Section title='Conversations'>
          <AgentConversations agentId={agent.id} />
        </Section>
        <Section title='Details' id={AGENT_DETAILS_ANCHOR}>
          <AgentDetails key={agent.id} agent={agent} />
        </Section>
      </main>
    </PageWithSlots>
  );
}
