// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// A whole conversation as text, to copy or to keep as a file (AGInterface#293, AGInteractive#48/#49).

import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { shownTime, useClient, writeProblem } from 'zephyrex';
import { CopyButton } from 'zephyrex/ui/copy-button';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { conversationFileName, exportConversation } from './conversationFile';
import { type Message, useMessages, writtenAt } from './conversationsApi';
import { authorOf, titleSlug } from './display';

/**
 * The conversation as Markdown: its title, then each message oldest first under who wrote it and
 * when. Messages are Markdown already, so they go in as they are.
 */
export function transcriptOf(title: string, messages: readonly Message[]): string {
  const parts = messages.map((message) => {
    const edited = (message.edited_at ?? '') === '' ? '' : ' (edited)';
    return `**${authorOf(message)}** · ${shownTime(writtenAt(message))}${edited}\n\n${message.content}`;
  });
  return `# ${title}\n\n${parts.join('\n\n---\n\n')}\n`;
}

/** A file name for the conversation's transcript, after its title. */
export const transcriptFileName = (title: string): string => `${titleSlug(title)}.md`;

const MARKDOWN = 'text/markdown;charset=utf-8';
const JSON_FILE = 'application/json';
const SAVE_FAILURE = 'The conversation could not be saved as a file.';

/** Saves `text` (of `type`) as a file called `name` through the browser's download. */
export function download(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Copy the whole conversation, download it as Markdown to read, or save it as a file to load again
 * here or in another app (AGInteractive#38). Shown once it has messages.
 */
export function TranscriptActions({
  conversationId,
  title,
}: {
  conversationId: string;
  title: string;
}): ReactElement | null {
  const client = useClient();
  const { data: messages = [] } = useMessages(conversationId);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (messages.length === 0) {
    return null;
  }
  const text = transcriptOf(title, messages);
  const save = async (): Promise<void> => {
    setSaving(true);
    setProblem(
      await writeProblem(
        (async (): Promise<void> => {
          const file = await exportConversation(client, conversationId);
          download(JSON.stringify(file, null, 2), conversationFileName(title), JSON_FILE);
        })(),
        SAVE_FAILURE,
      ),
    );
    setSaving(false);
  };
  return (
    <div className='grid justify-items-end gap-1'>
      <div className='flex flex-wrap gap-2'>
        <CopyButton content={text} label='Copy conversation' />
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => {
            download(text, transcriptFileName(title), MARKDOWN);
          }}
        >
          Download
        </Button>
        <Button type='button' variant='outline' size='sm' disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save as file'}
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}
