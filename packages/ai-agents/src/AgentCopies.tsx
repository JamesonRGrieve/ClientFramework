// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// Cloning an agent, saving it as a file and loading one (AGInterface#187), and what the new agent
// lacks. Everything a file brings (tool names, never_copied's words) is shown as plain text.

import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import Link from 'next/link.js';
import { type ChangeEvent, type ReactElement, useId, useState } from 'react';
import { type JsonValue, useClient, writeProblem } from 'zephyrex';
import { Alert, AlertDescription, AlertTitle } from 'zephyrex/ui/alert';
import { agentFileName, cloneAgent, exportAgent, importAgent, type NewCopy } from './agentCopiesApi';
import { useAgent, useAgents } from './agentsApi';
import { agentPagePath } from './routes';

/** `n` of `noun`, its plural made with an s. */
const counted = (n: number, noun: string): string => `${String(n)} ${noun}${n === 1 ? '' : 's'}`;

/** What it lacks, a sentence each, the tools after as a plain list. */
function leftOutLines({ leftOut }: NewCopy): string[] {
  const lines: string[] = [];
  if (leftOut.rotation) {
    lines.push('It has no rotation yet: choose one for it to think with.');
  }
  if (leftOut.context_prompts > 0) {
    lines.push(`${counted(leftOut.context_prompts, 'context prompt')} you can’t see stayed behind.`);
  }
  if (leftOut.provider_instances > 0) {
    lines.push(`${counted(leftOut.provider_instances, 'provider instance')} you can’t use stayed behind.`);
  }
  if (leftOut.tools_gone > 0) {
    lines.push(`${counted(leftOut.tools_gone, 'tool')} it had no longer exist.`);
  }
  if (leftOut.never_copied.length > 0) {
    lines.push(`Never copied: ${leftOut.never_copied.join(', ')}.`);
  }
  return lines;
}

/**
 * The agent just made and what it lacks. A loaded agent comes with a warning before any tools are
 * granted to it: its prompts were written by whoever made the file, and with tools it acts as the user.
 */
function NewCopyNotice({ copy, loaded }: { copy: NewCopy; loaded: boolean }): ReactElement {
  const { agent, leftOut } = copy;
  return (
    <div className='grid gap-2 text-sm' role='status'>
      <p>
        Made{' '}
        <Link href={agentPagePath(agent.id)} className='font-medium underline underline-offset-2'>
          {agent.name}
        </Link>
        , yours.
      </p>
      {leftOutLines(copy).map((line) => (
        <p key={line} className='text-muted-foreground'>
          {line}
        </p>
      ))}
      {leftOut.tools.length > 0 && (
        <div className='grid gap-1'>
          <p>
            {loaded
              ? 'Its file names these tools. It has none of them until you grant them:'
              : 'Only an administrator may grant it these, so it doesn’t have them:'}
          </p>
          <ul aria-label='Tools it doesn’t have' className='list-disc pl-5'>
            {leftOut.tools.map(({ extension, name }) => (
              <li key={`${extension}/${name}`}>
                {name} <span className='text-muted-foreground'>({extension})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {loaded && (
        <Alert>
          <AlertTitle>Before you grant it any tools</AlertTitle>
          <AlertDescription>
            Its prompts were written by whoever made the file, not by you. Once it has tools, it acts with your permissions:
            read its context prompts first.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

/** Saves `body` as the file `name` through the browser. */
function download(name: string, body: JsonValue): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Cloning agent `agentId` into a new one of the user's, and saving it as a file. */
export function AgentCopyFunctions({ agentId }: { agentId: string }): ReactElement | null {
  const client = useClient();
  const { data: agent } = useAgent(agentId);
  const { mutate: refreshAgents } = useAgents();
  const [copy, setCopy] = useState<NewCopy | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (agent === undefined || agent === null) {
    return null;
  }
  const run = (work: () => Promise<void>, failure: string): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      setProblem(await writeProblem(work(), failure));
      setPending(false);
    })();
  };
  return (
    <div className='grid gap-2'>
      <div className='flex flex-wrap gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={pending}
          onClick={() =>
            run(async () => {
              setCopy(await cloneAgent(client, agent.id));
              await refreshAgents();
            }, 'The agent could not be cloned.')
          }
        >
          Clone it
        </Button>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={pending}
          onClick={() =>
            run(async () => {
              download(agentFileName(agent.name), await exportAgent(client, agent.id));
            }, 'The agent could not be saved as a file.')
          }
        >
          Save as a file
        </Button>
      </div>
      {copy !== null && <NewCopyNotice copy={copy} loaded={false} />}
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** Loading a new agent of the user's from a file an export made. */
export function ImportAgent(): ReactElement {
  const client = useClient();
  const id = useId();
  const { mutate: refreshAgents } = useAgents();
  const [copy, setCopy] = useState<NewCopy | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const load = (event: ChangeEvent<HTMLInputElement>): void => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    setPending(true);
    setProblem(null);
    setCopy(null);
    const loading = (async (): Promise<void> => {
      setCopy(await importAgent(client, await file.text()));
      await refreshAgents();
    })();
    void (async (): Promise<void> => {
      setProblem(await writeProblem(loading, 'The agent could not be loaded.'));
      setPending(false);
      // The same file can be chosen again.
      input.value = '';
    })();
  };
  return (
    <div className='grid gap-2'>
      <Label htmlFor={id}>Load an agent from a file</Label>
      <input id={id} type='file' accept='.json,application/json' disabled={pending} className='text-sm' onChange={load} />
      {copy !== null && <NewCopyNotice copy={copy} loaded />}
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}
