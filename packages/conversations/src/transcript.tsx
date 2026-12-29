// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// A whole conversation as text, to copy or to keep as a file (AGInterface#293, AGInteractive#48/#49).

import { Button } from '@jgrieve/forms/components/ui/button';
import type { ReactElement } from 'react';
import { shownTime } from 'zephyrex';
import { CopyButton } from 'zephyrex/ui/copy-button';
import { type Message, useMessages } from './conversationsApi';
import { authorOf } from './display';

/**
 * The conversation as Markdown: its title, then each message oldest first under who wrote it and
 * when. Messages are Markdown already, so they go in as they are.
 */
export function transcriptOf(title: string, messages: readonly Message[]): string {
  const parts = messages.map((message) => {
    const edited = (message.edited_at ?? '') === '' ? '' : ' (edited)';
    return `**${authorOf(message)}** · ${shownTime(message.created_at)}${edited}\n\n${message.content}`;
  });
  return `# ${title}\n\n${parts.join('\n\n---\n\n')}\n`;
}

/** A file name for the conversation: its title in lower case, letters and digits joined by dashes. */
export function transcriptFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug === '' ? 'conversation' : slug}.md`;
}

/** Saves `text` as a file called `name` through the browser's download. */
function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Copy the whole conversation, or download it as a Markdown file. Shown once it has messages. */
export function TranscriptActions({
  conversationId,
  title,
}: {
  conversationId: string;
  title: string;
}): ReactElement | null {
  const { data: messages = [] } = useMessages(conversationId);
  if (messages.length === 0) {
    return null;
  }
  const text = transcriptOf(title, messages);
  return (
    <div className='flex flex-wrap gap-2'>
      <CopyButton content={text} label='Copy conversation' />
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() => {
          download(text, transcriptFileName(title));
        }}
      >
        Download
      </Button>
    </div>
  );
}
