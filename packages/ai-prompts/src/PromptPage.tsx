// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { PageHeader } from 'zephyrex/ui/page-header';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import Link from 'next/link.js';
import type { ReactElement } from 'react';
import { PageWithSlots } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { PromptArguments } from './PromptArguments';
import { PromptEditor } from './PromptEditor';
import { usePrompt } from './promptsApi';
import { PROMPT_PAGE, PROMPTS_PATH } from './routes';
import { TryPrompt } from './TryPrompt';

/** One prompt: its text, its arguments' defaults, trying it, and what extensions add (its webhooks, from @zephyrex/ai-chains). */
export function PromptPage({ params }: { params: Record<string, string> }): ReactElement {
  const promptId = params['promptId'] ?? '';
  const { data: prompt, error, isLoading, mutate } = usePrompt(promptId);

  if (error !== undefined) {
    return <LoadProblem className='m-4' what='the prompt' error={error} onRetry={mutate} />;
  }
  if (prompt === undefined || prompt === null) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {isLoading ? 'Loading…' : 'This prompt does not exist or is not yours to see.'}{' '}
        <Link href={PROMPTS_PATH} className='underline'>
          Back to your prompts
        </Link>
      </p>
    );
  }

  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      <PageHeader
        title={prompt.name === null || prompt.name === undefined || prompt.name === '' ? 'Untitled prompt' : prompt.name}
        back={{ href: PROMPTS_PATH, label: 'Prompts' }}
      />
      <PageWithSlots name={PROMPT_PAGE} pageProps={{ promptId: prompt.id }}>
        <Card>
          <CardHeader>
            <CardTitle>Prompt</CardTitle>
          </CardHeader>
          <CardContent>
            <PromptEditor key={prompt.id} prompt={prompt} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Arguments</CardTitle>
            <CardDescription>Each variable&apos;s default; a variable with none must be given a value.</CardDescription>
          </CardHeader>
          <CardContent>
            <PromptArguments prompt={prompt} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Try it</CardTitle>
          </CardHeader>
          <CardContent>
            <TryPrompt key={prompt.id} prompt={prompt} />
          </CardContent>
        </Card>
      </PageWithSlots>
    </main>
  );
}
