// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { type Prompt, usePrompts } from '@zephyrex/ai-prompts';
import { type Conversation, useConversations } from '@zephyrex/conversations';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type ReactNode, type SyntheticEvent, useId, useState } from 'react';
import { GuardedConflict, useClient, writeProblem } from 'zephyrex';
import {
  type ConversationSeat,
  RESPONSE_STYLES,
  type ResponseStyle,
  type SeatsOf,
  seatInConversation,
  useConversationSeats,
  useSeatActions,
} from './agentsApi';

const NONE = '';
const CHANGE_FAILURE = 'The seat could not be changed.';
const LEAVE_FAILURE = 'It could not leave.';
const STYLE_LABEL = 'How it answers here';
const OWN_STYLE_LABEL = 'Its own style here';
const NO_OWN_STYLE = 'No prompt of its own';
const UNSEEN_PROMPT = 'A prompt you can no longer see';
const UNLISTED_PROMPT = 'A prompt of its own';

/** What each response style is called on screen; none leaves the agent's answers as they are. */
const STYLE_NAMES: Record<ResponseStyle, string> = {
  short: 'Short',
  detailed: 'Detailed',
  simple: 'In simple words',
  formal: 'Formal',
};
const AS_USUAL = 'As it usually does';

/** A style's name on screen, or that it has none. */
const styleName = (style: ResponseStyle | null | undefined): string =>
  style === null || style === undefined ? AS_USUAL : STYLE_NAMES[style];

/**
 * A seat's own style prompt by name: none, one listed, or one the user can't see (the server leaves
 * its text out for them). Until the user's prompts have loaded (`undefined`: loading, or the read
 * failed), a prompt not yet known is only said to be one of its own.
 */
export function ownStyleName(
  promptId: string | null | undefined,
  prompts: readonly Pick<Prompt, 'id' | 'name'>[] | undefined,
): string {
  if (promptId === null || promptId === undefined || promptId === NONE) {
    return NO_OWN_STYLE;
  }
  const prompt = prompts?.find(({ id }) => id === promptId);
  if (prompt === undefined) {
    return prompts === undefined ? UNLISTED_PROMPT : UNSEEN_PROMPT;
  }
  return (prompt.name ?? '') === '' ? 'Untitled prompt' : (prompt.name ?? '');
}

/** The style a picker's value names, or none. */
const styleOf = (value: string): ResponseStyle | null => RESPONSE_STYLES.find((style) => style === value) ?? null;

/** A conversation's name as listed: a group chat's name, else that it is a direct one. */
export const conversationName = (conversation: Pick<Conversation, 'name' | 'is_group_chat'> | undefined): string =>
  conversation === undefined
    ? 'A conversation you can no longer see'
    : (conversation.name ?? '') === ''
      ? conversation.is_group_chat
        ? 'Untitled chat'
        : 'Direct conversation'
      : (conversation.name ?? '');

/**
 * One seat, listed among those `of` names under `title` (its conversation on an agent's page, its
 * agent on a conversation's): whether the agent takes part, answers every message and how it sounds,
 * each saved guarded by the seat; or ending it, by the button `leave` names.
 */
export function SeatRow({
  seat,
  of,
  title,
  leave,
}: {
  seat: ConversationSeat;
  of: SeatsOf;
  title: ReactNode;
  leave: string;
}): ReactElement {
  const ids = { active: useId(), auto: useId(), style: useId(), own: useId() };
  const { update, remove } = useSeatActions(of);
  const { data: loadedPrompts, error: promptsError } = usePrompts();
  // A failed read is as good as no list: nothing can be said about a prompt it would have named.
  const listed = promptsError === undefined ? loadedPrompts : undefined;
  const prompts = listed ?? [];
  const ownPrompt = seat.prompt_id ?? NONE;
  const ownUnlisted = ownPrompt !== NONE && !prompts.some(({ id }) => id === ownPrompt);
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<boolean>, fallback: string): void => {
    void writeProblem(writing, fallback).then(setProblem);
  };
  return (
    <li className='grid gap-2 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='font-medium'>{title}</span>
        <Button type='button' size='sm' variant='ghost' onClick={() => settle(remove.save(seat, {}), LEAVE_FAILURE)}>
          {leave}
        </Button>
      </div>
      <fieldset className='flex flex-wrap gap-4'>
        <legend className='sr-only'>How it takes part</legend>
        <div className='flex items-center gap-2'>
          <input
            id={ids.active}
            type='checkbox'
            checked={seat.active}
            onChange={() => settle(update.save(seat, { active: !seat.active }), CHANGE_FAILURE)}
          />
          <Label htmlFor={ids.active}>Takes part</Label>
        </div>
        <div className='flex items-center gap-2'>
          <input
            id={ids.auto}
            type='checkbox'
            checked={seat.auto_respond}
            onChange={() => settle(update.save(seat, { auto_respond: !seat.auto_respond }), CHANGE_FAILURE)}
          />
          <Label htmlFor={ids.auto}>Answers every message</Label>
        </div>
        <div className='flex items-center gap-2'>
          <Label htmlFor={ids.style}>{STYLE_LABEL}</Label>
          <select
            id={ids.style}
            className='rounded-md border bg-background px-2 py-1 text-sm'
            value={seat.response_style ?? NONE}
            onChange={(event) => settle(update.save(seat, { response_style: styleOf(event.target.value) }), CHANGE_FAILURE)}
          >
            <option value={NONE}>{AS_USUAL}</option>
            {RESPONSE_STYLES.map((style) => (
              <option key={style} value={style}>
                {STYLE_NAMES[style]}
              </option>
            ))}
          </select>
        </div>
        <div className='flex items-center gap-2'>
          <Label htmlFor={ids.own}>{OWN_STYLE_LABEL}</Label>
          <select
            id={ids.own}
            className='rounded-md border bg-background px-2 py-1 text-sm'
            value={ownPrompt}
            onChange={(event) =>
              settle(
                update.save(seat, { prompt_id: event.target.value === NONE ? null : event.target.value }),
                CHANGE_FAILURE,
              )
            }
          >
            <option value={NONE}>{NO_OWN_STYLE}</option>
            {ownUnlisted && <option value={ownPrompt}>{ownStyleName(ownPrompt, listed)}</option>}
            {prompts.map((prompt) => (
              <option key={prompt.id} value={prompt.id}>
                {ownStyleName(prompt.id, listed)}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
      <GuardedConflict
        action={update}
        fields={[
          { key: 'active', label: 'Takes part', format: ({ active }) => (active === true ? 'Yes' : 'No') },
          {
            key: 'auto_respond',
            label: 'Answers every message',
            format: ({ auto_respond: auto }) => (auto === true ? 'Yes' : 'No'),
          },
          { key: 'response_style', label: STYLE_LABEL, format: ({ response_style: style }) => styleName(style) },
          {
            key: 'prompt_id',
            label: OWN_STYLE_LABEL,
            format: ({ prompt_id: promptId }) => ownStyleName(promptId, listed),
          },
        ]}
        onResolve={(writing) => settle(writing, CHANGE_FAILURE)}
      />
      <GuardedConflict
        action={remove}
        applyLabel={`${leave} anyway`}
        onResolve={(writing) => settle(writing, LEAVE_FAILURE)}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** The conversations the agent takes part in, and seating it in another of the user's. */
export function AgentConversations({ agentId }: { agentId: string }): ReactElement {
  const client = useClient();
  const ids = { conversation: useId(), auto: useId() };
  const { data: loadedSeats, error: seatsError, mutate: retrySeats } = useConversationSeats(agentId);
  const seats = loadedSeats ?? [];
  const { data: conversations = [] } = useConversations();
  const [chosen, setChosen] = useState(NONE);
  const [autoRespond, setAutoRespond] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const seated = new Set(seats.map(({ conversation_id: id }) => id));

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (chosen === NONE) {
      setProblem('Choose a conversation.');
      return;
    }
    const seating = (async (): Promise<void> => {
      await seatInConversation(client, agentId, chosen, autoRespond);
      setChosen(NONE);
    })();
    void writeProblem(seating, 'It could not join the conversation.').then(setProblem);
  };

  return (
    <div className='grid gap-3'>
      {seatsError !== undefined && <LoadProblem what='its conversations' error={seatsError} onRetry={retrySeats} />}
      {seatsError === undefined && seats.length === 0 && (
        <p className='text-sm text-muted-foreground'>It takes part in no conversations.</p>
      )}
      {seats.length > 0 && (
        <ul aria-label='Its conversations' className='divide-y rounded-md border'>
          {seats.map((seat) => (
            <SeatRow
              key={seat.id}
              seat={seat}
              of={{ agent_id: agentId }}
              title={conversationName(conversations.find(({ id }) => id === seat.conversation_id))}
              leave='Leave'
            />
          ))}
        </ul>
      )}
      <form aria-label='Seat it in a conversation' className='grid gap-2' noValidate onSubmit={submit}>
        <div className='grid gap-1'>
          <Label htmlFor={ids.conversation}>Join a conversation</Label>
          <select
            id={ids.conversation}
            className='rounded-md border bg-background px-2 py-2 text-sm'
            value={chosen}
            onChange={(event) => {
              setChosen(event.target.value);
              setProblem(null);
            }}
          >
            <option value={NONE}>Choose a conversation…</option>
            {conversations
              .filter(({ id }) => !seated.has(id))
              .map((conversation) => (
                <option key={conversation.id} value={conversation.id}>
                  {conversationName(conversation)}
                </option>
              ))}
          </select>
        </div>
        <div className='flex items-center gap-2'>
          <input
            id={ids.auto}
            type='checkbox'
            checked={autoRespond}
            onChange={(event) => setAutoRespond(event.target.checked)}
          />
          <Label htmlFor={ids.auto}>Answer every message</Label>
        </div>
        <div>
          {/* Until its seats have loaded, a conversation it is already in can't be told apart. */}
          <Button type='submit' disabled={loadedSeats === undefined}>
            Join
          </Button>
        </div>
      </form>
      <ProblemText>{problem}</ProblemText>
    </div>
  );
}
