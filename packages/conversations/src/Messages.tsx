// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { ListStatus } from 'zephyrex/ui/list-status';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { CopyButton } from 'zephyrex/ui/copy-button';
import MarkdownBlock from 'zephyrex/components/markdown/MarkdownBlock';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import {
  type ConflictField,
  GuardedConflict,
  MESSAGE_PARAM,
  messageElementId,
  shownTime,
  useClient,
  useDraft,
  useEditBase,
  useLinkedId,
  useLinkedTarget,
  writeProblem,
} from 'zephyrex';
import { Textarea } from 'zephyrex/ui/textarea';
import { isImported, type Message, sendMessage, useMessageActions, useMessages, writtenAt } from './conversationsApi';
import { authorOf } from './display';
import { MessageFeedback } from './MessageFeedback';
import { messageLinkPath } from './routes';
import { VoiceRecorder } from './VoiceRecorder';

const EDIT_FAILURE = 'The message could not be saved.';
const REMOVE_FAILURE = 'The message could not be deleted.';
const COMPOSE_ROWS = 3;
/** How much of a message a reply quotes. */
const QUOTE_LENGTH = 80;

const CONFLICT_FIELDS: readonly ConflictField<Message>[] = [{ key: 'content', label: 'Message' }];

const contentOf = ({ content }: Message): string => content;

/** The start of a message, as a reply quotes it. */
export const quoted = (content: string): string =>
  content.length > QUOTE_LENGTH ? `${content.slice(0, QUOTE_LENGTH).trimEnd()}…` : content;

/** Change the text of one of the user's messages, saved over the message as it was opened. */
function MessageEditor({ message, onClose }: { message: Message; onClose: () => void }): ReactElement {
  const id = useId();
  const { update } = useMessageActions(message.conversation_id);
  const { base, rebaseOnSave } = useEditBase(message);
  const [content, setContent] = useDraft(base, contentOf);
  const [problem, setProblem] = useState<string | null>(null);

  const settle = async (saving: Promise<boolean>): Promise<void> => {
    try {
      if (await rebaseOnSave(saving)) {
        onClose();
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : EDIT_FAILURE);
    }
  };

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (content.trim() === '') {
      setProblem('A message needs some text; delete it instead.');
      return;
    }
    if (content === base.content) {
      onClose();
      return;
    }
    void settle(update.save(base, { content }));
  };

  // The conflict panel sits beside the form, not in it: its choices are not the form's fields.
  return (
    <div className='grid gap-2'>
      <form className='grid gap-2' onSubmit={submit}>
        <Label htmlFor={id} className='sr-only'>
          Edit message
        </Label>
        <Textarea
          id={id}
          rows={COMPOSE_ROWS}
          value={content}
          onChange={(event) => {
            setContent(event.target.value);
            setProblem(null);
          }}
        />
        <div className='flex gap-2'>
          <Button type='submit' size='sm'>
            Save
          </Button>
          <Button type='button' size='sm' variant='ghost' onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
      <GuardedConflict
        action={update}
        fields={CONFLICT_FIELDS}
        onResolve={(writing) => {
          void settle(writing);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}

/** The address of a link to `message`, whole when there is a window to take the origin from. */
const messageLink = (message: Message): string => {
  const path = messageLinkPath(message.conversation_id, message.id);
  return typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
};

/**
 * One message: who wrote it and when, what it replies to, and what the user may do with it. When the
 * address links to it (`linked`), the page scrolls to it and it is marked.
 */
function MessageItem({
  message,
  parent,
  viewerId,
  ownerView,
  linked,
  onReply,
}: {
  message: Message;
  parent: Message | undefined;
  viewerId: string | undefined;
  ownerView: boolean;
  linked: boolean;
  onReply: (message: Message) => void;
}): ReactElement {
  const target = useLinkedTarget(linked);
  const { remove } = useMessageActions(message.conversation_id);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fromAgent = message.user_id === null || message.user_id === undefined;
  // A message loaded from a file is never the loader's own post, whatever user_id says.
  const mine = !fromAgent && !isImported(message) && message.user_id === viewerId;

  const settleRemove = async (removing: Promise<boolean>): Promise<void> => {
    setProblem(await writeProblem(removing, REMOVE_FAILURE));
  };

  return (
    <li
      ref={target}
      id={messageElementId(message.id)}
      tabIndex={-1}
      aria-current={linked ? 'location' : undefined}
      className={`grid gap-1 px-4 py-3 text-sm outline-none${linked ? ' bg-accent/60' : ''}`}
    >
      <div className='flex flex-wrap items-baseline gap-2'>
        <span className='font-medium'>{authorOf(message)}</span>
        <span className='text-xs text-muted-foreground'>
          {shownTime(writtenAt(message))}
          {(message.edited_at ?? '') !== '' && ' · edited'}
        </span>
      </div>
      {message.parent_id !== null && message.parent_id !== undefined && (
        <p className='border-l-2 pl-2 text-xs text-muted-foreground'>
          {parent === undefined
            ? 'Replying to a message that is gone'
            : `Replying to ${authorOf(parent)}: ${quoted(parent.content)}`}
        </p>
      )}
      {editing ? (
        <MessageEditor message={message} onClose={() => setEditing(false)} />
      ) : (
        // Headings, lists and code boxes show as such, not as the marks that make them.
        <div className='min-w-0 wrap-anywhere [&_p]:my-1'>
          <MarkdownBlock content={message.content} />
        </div>
      )}
      {!editing && (
        <div className='flex flex-wrap gap-1'>
          <Button type='button' size='sm' variant='ghost' onClick={() => onReply(message)}>
            Reply
          </Button>
          <CopyButton content={messageLink(message)} label='Copy link' />
          {mine && (
            <Button type='button' size='sm' variant='ghost' onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          {(mine || ownerView) && (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={() => {
                setProblem(null);
                void settleRemove(remove.save(message, {}));
              }}
            >
              Delete
            </Button>
          )}
        </div>
      )}
      {!editing && fromAgent && <MessageFeedback messageId={message.id} />}
      <GuardedConflict
        action={remove}
        applyLabel='Delete anyway'
        onResolve={(writing) => {
          void settleRemove(writing);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** Write a message, or a reply to `replyTo`. */
function Compose({
  conversationId,
  replyTo,
  onSent,
  onCancelReply,
}: {
  conversationId: string;
  replyTo: Message | null;
  onSent: () => void;
  onCancelReply: () => void;
}): ReactElement {
  const client = useClient();
  const id = useId();
  const { mutate: refreshMessages } = useMessages(conversationId);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (text.trim() === '') {
      return;
    }
    setPending(true);
    const sending = (async (): Promise<void> => {
      await sendMessage(client, conversationId, text.trim(), replyTo?.id ?? null);
      await refreshMessages();
      setText('');
      onSent();
    })();
    void (async (): Promise<void> => {
      setProblem(await writeProblem(sending, 'The message could not be sent.'));
      setPending(false);
    })();
  };

  return (
    <form aria-label='Write a message' className='grid gap-2' onSubmit={submit}>
      {replyTo !== null && (
        <p className='flex items-center gap-2 text-xs text-muted-foreground'>
          Replying to {authorOf(replyTo)}: {quoted(replyTo.content)}
          <Button type='button' size='sm' variant='ghost' onClick={onCancelReply}>
            Cancel reply
          </Button>
        </p>
      )}
      <Label htmlFor={id}>{replyTo === null ? 'Message' : 'Reply'}</Label>
      <Textarea
        id={id}
        rows={COMPOSE_ROWS}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setProblem(null);
        }}
      />
      <div className='flex flex-wrap items-start gap-2'>
        <Button type='submit' disabled={pending || text.trim() === ''}>
          Send
        </Button>
        <VoiceRecorder
          conversationId={conversationId}
          parentId={replyTo?.id ?? null}
          onSent={async () => {
            await refreshMessages();
            onSent();
          }}
        />
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/**
 * A conversation's messages, oldest first, and a form to write one. The viewer edits their own
 * messages and deletes them; the conversation's owner (`ownerView`) deletes anyone's.
 */
export function Messages({
  conversationId,
  viewerId,
  ownerView,
}: {
  conversationId: string;
  viewerId: string | undefined;
  ownerView: boolean;
}): ReactElement {
  const { data: messages = [], error, isLoading, mutate } = useMessages(conversationId);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const linkedId = useLinkedId(MESSAGE_PARAM);
  const byId = new Map(messages.map((message) => [message.id, message]));
  const linkMissing = linkedId !== null && error === undefined && !isLoading && !byId.has(linkedId);

  return (
    <div className='grid gap-4'>
      {error !== undefined && <LoadProblem what='the messages' error={error} onRetry={mutate} />}
      {linkMissing && (
        <p role='status' className='text-sm text-muted-foreground'>
          The linked message is not in this conversation. It may have been deleted.
        </p>
      )}
      {error === undefined && messages.length === 0 && <ListStatus loading={isLoading}>No messages yet.</ListStatus>}
      {messages.length > 0 && (
        <ol aria-label='Messages' className='divide-y rounded-md border'>
          {messages.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              parent={
                message.parent_id === null || message.parent_id === undefined ? undefined : byId.get(message.parent_id)
              }
              viewerId={viewerId}
              ownerView={ownerView}
              linked={message.id === linkedId}
              onReply={setReplyTo}
            />
          ))}
        </ol>
      )}
      <Compose
        conversationId={conversationId}
        replyTo={replyTo}
        onSent={() => setReplyTo(null)}
        onCancelReply={() => setReplyTo(null)}
      />
    </div>
  );
}
