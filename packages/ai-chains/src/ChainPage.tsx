// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { PageHeader } from 'zephyrex/ui/page-header';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import Link from 'next/link.js';
import type { ReactElement, ReactNode } from 'react';
import { PageWithSlots } from 'zephyrex';
import { AccessDenials } from 'zephyrex/pages/access';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ChainDetails } from './ChainDetails';
import { ChainRuns } from './ChainRuns';
import { CHAIN_DETAILS_ANCHOR, ChainSidebar } from './ChainSidebar';
import { useChain } from './chainsApi';
import { ChainSteps } from './ChainSteps';
import { ChainWebhooks } from './ChainWebhooks';
import { CHAIN_PAGE, CHAINS_PATH } from './routes';
import { RunChain } from './RunChain';

/** A titled card on the chain's page. */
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

/** One chain: running it, its steps, what its runs did, the webhooks that start it, and its details and bounds. */
export function ChainPage({ params }: { params: Record<string, string> }): ReactElement {
  const chainId = params['chainId'] ?? '';
  const { data: chain, error, isLoading, mutate } = useChain(chainId);

  if (error !== undefined) {
    return <LoadProblem className='m-4' what='the chain' error={error} onRetry={mutate} />;
  }
  if (chain === undefined || chain === null) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {isLoading ? 'Loading…' : 'This chain does not exist or is not yours to see.'}{' '}
        <Link href={CHAINS_PATH} className='underline'>
          Back to your chains
        </Link>
      </p>
    );
  }

  return (
    <PageWithSlots
      name={CHAIN_PAGE}
      pageProps={{ chainId: chain.id }}
      sidebar={<ChainSidebar chainId={chain.id} />}
      sidebarTitle='Chain management'
    >
      <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
        <PageHeader
          title={chain.name}
          back={{ href: CHAINS_PATH, label: 'Chains' }}
          description={(chain.description ?? '') === '' ? undefined : chain.description}
        />
        <Section title='Run it' description='It runs as you, within its bounds.'>
          <RunChain chainId={chain.id} />
        </Section>
        <Section title='Steps' description='Run lowest position first; a condition may jump.'>
          <ChainSteps chainId={chain.id} />
        </Section>
        <Section title='Runs' description='How each run went, and the steps it executed.'>
          <ChainRuns chainId={chain.id} />
        </Section>
        <Section title='Webhooks' description='Another program starts it by a signed call, as you.'>
          <ChainWebhooks target={{ kind: 'chain', id: chain.id }} />
        </Section>
        <Section title='Kept out' description='Who may not reach it, whatever they are granted.'>
          <AccessDenials resourceType='chains' resourceId={chain.id} />
        </Section>
        <Section title='Details' id={CHAIN_DETAILS_ANCHOR}>
          <ChainDetails key={chain.id} chain={chain} />
        </Section>
      </main>
    </PageWithSlots>
  );
}
