// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// What a share link opens, for anyone, signed in or not (AGInfrastructure#89, AGInteractive#39).
// The token is read from the address's fragment once, then taken out of the address, so it isn't
// kept in history, bookmarked or copied on; the page is served with no Referer (noReferrerRoutes).

import { type ReactElement, useEffect, useRef, useState } from 'react';
import { ApiError, shownTime, useClient } from 'zephyrex';
import MarkdownBlock from 'zephyrex/components/markdown/MarkdownBlock';
import { Card, CardContent, CardDescription, CardHeader } from 'zephyrex/ui/card';
import type { ConversationFile } from './conversationFile';
import { fileAuthorName } from './display';
import { openShare, tokenOf } from './shareApi';

const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;

const NO_TOKEN = 'This link has nothing to open. Check that it was copied whole.';
const NOT_SHARED = 'Nothing is shared at this link. It may have ended, or been copied wrong.';
const TOO_OFTEN = 'This link is being opened too often. Try again in a minute.';
const FAILED = 'The shared conversation could not be opened. Try again later.';

type Opened = { kind: 'loading' } | { kind: 'problem'; text: string } | { kind: 'open'; file: ConversationFile };

/** Why a share didn't open, in words, by the answer's status: every link that opens nothing is one same 404. */
const PROBLEMS: ReadonlyMap<number, string> = new Map([
  [HTTP_NOT_FOUND, NOT_SHARED],
  [HTTP_TOO_MANY, TOO_OFTEN],
]);

/** The shared conversation, read-only: each message under who wrote it and when. */
export function SharedConversationPage(): ReactElement {
  const client = useClient();
  // Read once: the address no longer carries it after the first read (and React may run effects twice).
  const token = useRef<string | null | undefined>(undefined);
  const [opened, setOpened] = useState<Opened>({ kind: 'loading' });

  useEffect(() => {
    if (token.current === undefined) {
      token.current = tokenOf(window.location.hash);
      if (window.location.hash !== '') {
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
      }
    }
    const shared = token.current;
    if (shared === null) {
      setOpened({ kind: 'problem', text: NO_TOKEN });
      return;
    }
    let current = true;
    const open = async (): Promise<void> => {
      try {
        const loaded = await openShare(client, shared);
        if (current) {
          setOpened({ kind: 'open', file: loaded });
        }
      } catch (error) {
        if (current) {
          const text = error instanceof ApiError ? PROBLEMS.get(error.status) : undefined;
          setOpened({ kind: 'problem', text: text ?? FAILED });
        }
      }
    };
    void open();
    return () => {
      current = false;
    };
  }, [client]);

  if (opened.kind === 'loading') {
    return <p className='p-4 text-sm text-muted-foreground'>Opening…</p>;
  }
  if (opened.kind === 'problem') {
    return (
      <p role='alert' className='p-4 text-sm'>
        {opened.text}
      </p>
    );
  }
  const { file } = opened;
  const names = new Map(file.authors.map((author) => [author.ref, fileAuthorName(author)]));
  const title = (file.conversation.name ?? '') === '' ? 'Shared conversation' : (file.conversation.name ?? '');
  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      <Card>
        <CardHeader>
          <h1 className='text-lg font-semibold leading-tight tracking-tight'>{title}</h1>
          <CardDescription>A read-only copy, shared by link: the messages written up to when it was shared.</CardDescription>
        </CardHeader>
        <CardContent>
          {file.messages.length === 0 ? (
            <p className='text-sm text-muted-foreground'>No messages were shared.</p>
          ) : (
            <ol aria-label='Messages' className='grid gap-3'>
              {file.messages.map((message) => (
                <li key={message.ref} className='grid gap-1 rounded-md border px-3 py-2'>
                  <p className='text-xs text-muted-foreground'>
                    <span className='font-medium text-foreground'>{names.get(message.author) ?? 'Someone'}</span> ·{' '}
                    {shownTime(message.written_at)}
                    {(message.edited_at ?? '') === '' ? '' : ' (edited)'}
                  </p>
                  {message.withheld === true ? (
                    <p className='text-sm italic text-muted-foreground'>Edited after it was shared, so not shown.</p>
                  ) : (
                    <div className='min-w-0 wrap-anywhere [&_p]:my-1'>
                      <MarkdownBlock content={message.content} ownMediaOnly />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
