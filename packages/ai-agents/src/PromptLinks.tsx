// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { usePrompts } from '@zephyrex/ai-prompts';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { type Conflict, ConflictPanel, type GuardedSave, type Versioned, writeProblem } from 'zephyrex';

const NONE = '';

/** A link to a prompt: an agent's or a project's. */
interface PromptLink extends Versioned {
  id: string;
  prompt_id: string;
}

/**
 * Prompts whose text goes into the context of every turn (an agent's) or conversation (a project's),
 * in the order linked: each by name, unlinking it guarded by the link as loaded, and linking another.
 * `links` is the read of the links (an SWR response): until it has loaded, nothing can be linked, so
 * a prompt already linked is never linked twice; when it fails, the failure shows with a retry.
 */
export function PromptLinks<T extends PromptLink>({
  links,
  link,
  unlink,
}: {
  links: { data: readonly T[] | undefined; error: Error | undefined; mutate: () => Promise<unknown> };
  link: (promptId: string) => Promise<void>;
  unlink: GuardedSave<T>;
}): ReactElement {
  const id = useId();
  const { data: prompts = [] } = usePrompts();
  const [chosen, setChosen] = useState(NONE);
  const [problem, setProblem] = useState<string | null>(null);
  const { data: loaded, error, mutate: retry } = links;
  const rows = loaded ?? [];
  const linked = new Set(rows.map(({ prompt_id: promptId }) => promptId));
  const nameOf = (promptId: string): string =>
    prompts.find((prompt) => prompt.id === promptId)?.name ?? 'A prompt you can no longer see';

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (chosen === NONE) {
      setProblem('Choose a prompt.');
      return;
    }
    const linking = (async (): Promise<void> => {
      await link(chosen);
      setChosen(NONE);
    })();
    void writeProblem(linking, 'The prompt could not be linked.').then(setProblem);
  };
  const settle = (unlinking: Promise<boolean>): void => {
    void writeProblem(unlinking, 'The prompt could not be unlinked.').then(setProblem);
  };
  const conflict: Conflict<T> | null = unlink.conflict;

  return (
    <div className='grid gap-3'>
      {error !== undefined && <LoadProblem what='the context prompts' error={error} onRetry={retry} />}
      {error === undefined && rows.length === 0 && <p className='text-sm text-muted-foreground'>No context prompts.</p>}
      {rows.length > 0 && (
        <ol aria-label='Context prompts' className='divide-y rounded-md border'>
          {rows.map((row) => (
            <li key={row.id} className='flex items-center justify-between gap-2 px-4 py-2 text-sm'>
              <span>{nameOf(row.prompt_id)}</span>
              <Button type='button' size='sm' variant='ghost' onClick={() => settle(unlink.save(row, {}))}>
                Unlink
              </Button>
            </li>
          ))}
        </ol>
      )}
      {conflict !== null && (
        <ConflictPanel
          conflict={conflict}
          fields={[]}
          applyLabel='Unlink anyway'
          onResolve={(merged) => settle(unlink.resolve(merged))}
          onDiscard={unlink.discard}
        />
      )}
      <form aria-label='Link a prompt' className='flex flex-wrap items-end gap-2' noValidate onSubmit={submit}>
        <div className='grid flex-1 gap-1'>
          <Label htmlFor={id}>Add a prompt</Label>
          <select
            id={id}
            className='rounded-md border bg-background px-2 py-2 text-sm'
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value={NONE}>Choose a prompt…</option>
            {prompts
              .filter((prompt) => !linked.has(prompt.id))
              .map((prompt) => (
                <option key={prompt.id} value={prompt.id}>
                  {prompt.name ?? 'Untitled prompt'}
                </option>
              ))}
          </select>
        </div>
        <Button type='submit' disabled={loaded === undefined}>
          Link
        </Button>
      </form>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}
