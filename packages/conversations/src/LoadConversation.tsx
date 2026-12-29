// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { useRouter } from 'next/navigation.js';
import { type ReactElement, type SyntheticEvent, useId, useRef, useState } from 'react';
import { useClient, writeProblem } from 'zephyrex';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { importConversation, readConversationFile } from './conversationFile';
import { useConversations } from './conversationsApi';
import { conversationPagePath } from './routes';

const LOAD_FAILURE = 'The conversation could not be loaded.';
const NO_FILE = 'Choose a saved conversation first.';

/**
 * Load a conversation saved as a file, here or in another app (AGInteractive#38): it becomes a new
 * conversation the user owns, and opens. A file that isn't a saved conversation is refused before
 * it is sent, with the reason beside the field.
 */
export function LoadConversation(): ReactElement {
  const client = useClient();
  const router = useRouter();
  const { mutate } = useConversations();
  const fieldId = useId();
  const problemId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const chosen = input.current?.files?.[0];
    if (chosen === undefined) {
      setProblem(NO_FILE);
      input.current?.focus();
      return;
    }
    const file = readConversationFile(await chosen.text());
    if (typeof file === 'string') {
      setProblem(file);
      input.current?.focus();
      return;
    }
    setLoading(true);
    const importing = importConversation(client, file);
    const failure = await writeProblem(importing, LOAD_FAILURE);
    setLoading(false);
    setProblem(failure);
    if (failure === null) {
      const loaded = await importing;
      await mutate();
      router.push(conversationPagePath(loaded.id));
    }
  };

  return (
    <form aria-label='Load from a file' noValidate className='grid gap-2' onSubmit={(event) => void load(event)}>
      <Label htmlFor={fieldId}>Load a saved conversation</Label>
      <div className='flex flex-wrap items-center gap-2'>
        <input
          ref={input}
          id={fieldId}
          type='file'
          accept='.json,application/json'
          aria-invalid={problem !== null}
          aria-describedby={problem === null ? undefined : problemId}
          className='text-sm file:mr-2 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1'
          onChange={() => setProblem(null)}
        />
        <Button type='submit' variant='outline' size='sm' disabled={loading}>
          {loading ? 'Loading…' : 'Load'}
        </Button>
      </div>
      <div id={problemId}>
        <ProblemText>{problem}</ProblemText>
      </div>
    </form>
  );
}
