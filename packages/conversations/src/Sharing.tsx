// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// Sharing a conversation by a read-only link (AGInfrastructure#89, AGInteractive#39): what everyone
// in it is told, and the owner's own screen to make, list and end links.

import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId, useState } from 'react';
import { shownTime, useClient, writeProblem } from 'zephyrex';
import { CopyButton } from 'zephyrex/ui/copy-button';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { RadioGroup, RadioGroupItem } from 'zephyrex/ui/radio-group';
import {
  DEFAULT_SHARE_DAYS,
  endShare,
  isLive,
  type Share,
  shareConversation,
  shareLink,
  useShares,
  useShareStatus,
} from './shareApi';

const DAY_MS = 86_400_000;

/** How long a new link lasts. `default` sends nothing, so the server's own default applies. */
const LENGTHS = [
  { value: 'default', label: `${String(DEFAULT_SHARE_DAYS)} days` },
  { value: '7', label: '7 days' },
  { value: '1', label: '1 day' },
  { value: 'never', label: 'Until I end it' },
] as const;
type Length = (typeof LENGTHS)[number]['value'];

/** The end to ask for: undefined for the server's default, null for none, else that many days from now. */
function endOf(length: Length, now: number = Date.now()): string | null | undefined {
  if (length === 'default') {
    return undefined;
  }
  if (length === 'never') {
    return null;
  }
  return new Date(now + Number(length) * DAY_MS).toISOString();
}

const MAKE_FAILURE = 'The link could not be made.';
const END_FAILURE = 'The link could not be ended.';

/**
 * Told to everyone in the conversation while a link to it is live (operator, 2026-12-29): anyone
 * with the link can read what was written up to when it was made, names included.
 */
export function ShareNotice({ conversationId }: { conversationId: string }): ReactElement | null {
  const { data: since } = useShareStatus(conversationId);
  if (since === undefined || since === null) {
    return null;
  }
  return (
    <p role='status' className='rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm'>
      This conversation is shared by link since {shownTime(since)}. Anyone with the link can read the messages written
      up to when it was made, with the names of who wrote them.
    </p>
  );
}

/** When a share ends, in words. */
const endsIn = ({ expires_at: ends }: Share): string =>
  ends === null || ends === undefined ? 'no end; it lasts until you end it' : `ends ${shownTime(ends)}`;

/**
 * The owner's sharing screen: choose how long a new link lasts, make it (its link is shown once),
 * and see and end the live ones.
 */
export function ShareConversation({ conversationId }: { conversationId: string }): ReactElement {
  const client = useClient();
  const { data: shares = [], mutate } = useShares(conversationId);
  const { mutate: refreshStatus } = useShareStatus(conversationId);
  const lengthId = useId();
  const [length, setLength] = useState<Length>('default');
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const live = shares.filter((share) => isLive(share));

  const refresh = async (): Promise<void> => {
    await Promise.all([mutate(), refreshStatus()]);
  };

  const make = async (): Promise<void> => {
    setBusy(true);
    const making = shareConversation(client, conversationId, endOf(length));
    const failure = await writeProblem(making, MAKE_FAILURE);
    setProblem(failure);
    if (failure === null) {
      const { token } = await making;
      setMade(shareLink(window.location.origin, token));
      await refresh();
    }
    setBusy(false);
  };

  const end = async (share: Share): Promise<void> => {
    setBusy(true);
    const failure = await writeProblem(endShare(client, share), END_FAILURE);
    setProblem(failure);
    await refresh();
    setBusy(false);
  };

  return (
    <div className='grid gap-4'>
      <p className='text-sm text-muted-foreground'>
        Anyone with a link can read this conversation without signing in: the messages written up to when the link is
        made, and the names of who wrote them. Messages written later are not shown, and one edited later is shown as
        edited, without its text. Everyone in the conversation is told while a link is live.
      </p>
      <fieldset className='grid gap-2'>
        <legend className='text-sm font-medium'>How long a new link lasts</legend>
        <RadioGroup
          value={length}
          onValueChange={(value) => {
            setLength(LENGTHS.find((option) => option.value === value)?.value ?? 'default');
          }}
        >
          {LENGTHS.map(({ value, label }) => (
            <div key={value} className='flex items-center gap-2'>
              <RadioGroupItem value={value} id={`${lengthId}-${value}`} />
              <Label htmlFor={`${lengthId}-${value}`}>{label}</Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      <div className='flex flex-wrap items-center gap-2'>
        <Button type='button' disabled={busy} onClick={() => void make()}>
          {live.length === 0 ? 'Make a link' : 'Make a new link'}
        </Button>
      </div>
      {made !== null && (
        <div className='grid gap-1'>
          <Label htmlFor={`${lengthId}-made`}>The new link: copy it now, it is not shown again</Label>
          <div className='flex flex-wrap items-center gap-2'>
            <input
              id={`${lengthId}-made`}
              readOnly
              value={made}
              className='min-w-0 flex-1 rounded-md border bg-muted px-2 py-1 font-mono text-xs'
              onFocus={(event) => {
                event.currentTarget.select();
              }}
            />
            <CopyButton content={made} label='Copy link' />
          </div>
        </div>
      )}
      {problem !== null && <ProblemText>{problem}</ProblemText>}
      {live.length > 0 && (
        <ul aria-label='Live links' className='grid gap-2'>
          {live.map((share) => (
            <li key={share.id} className='flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2'>
              <span className='text-sm'>
                Made {shownTime(share.created_at)}; {endsIn(share)}
              </span>
              <Button type='button' variant='outline' size='sm' disabled={busy} onClick={() => void end(share)}>
                End this link
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
