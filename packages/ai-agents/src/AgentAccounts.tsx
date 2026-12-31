// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { GuardedConflict, useClient, useServerExtensions, useUser, writeProblem } from 'zephyrex';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type AgentAccount,
  accountTitle,
  connectAccount,
  type OutsideAccount,
  OUTSIDE_ACCOUNTS_EXTENSION,
  useAgentAccounts,
  useDisconnectAccount,
  useOutsideAccounts,
} from './agentAccountsApi';

export const NO_ACCOUNTS_SERVER = 'This server has no outside accounts to connect an agent to.';
export const NOT_ITS_USER =
  'Only the user it acts as can connect their accounts to it. You can remove a connection if you may change the agent.';

/** A provider's name as it reads: `google` is "Google". */
const providerName = (provider: string): string => provider.charAt(0).toUpperCase() + provider.slice(1);

/** One connection: the account (as far as the viewer can see it) and its removal, guarded by it as loaded. */
function ConnectionRow({
  agentId,
  connection,
  account,
}: {
  agentId: string;
  connection: AgentAccount;
  /** The viewer's own account it names, or undefined for one they can't see (or one unlinked since). */
  account: OutsideAccount | undefined;
}): ReactElement {
  const disconnect = useDisconnectAccount(agentId);
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<unknown>): void => {
    void writeProblem(writing, 'The account could not be disconnected.').then(setProblem);
  };
  const title =
    account === undefined
      ? `${providerName(connection.provider)}: an account you can’t see, or one unlinked`
      : accountTitle(account);
  return (
    <li className='grid gap-1 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span>{title}</span>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          aria-label={`Disconnect ${title}`}
          onClick={() => {
            settle(disconnect.save(connection, {}));
          }}
        >
          Disconnect
        </Button>
      </div>
      {account?.paused === true && (
        <span className='text-xs text-muted-foreground'>Paused: its tools are refused there until it is resumed.</span>
      )}
      <GuardedConflict action={disconnect} applyLabel='Disconnect anyway' onResolve={settle} />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** Picks one of the user's accounts not yet connected and connects it. */
function ConnectForm({ agentId, unconnected }: { agentId: string; unconnected: readonly OutsideAccount[] }): ReactElement {
  const client = useClient();
  const id = useId();
  const { mutate } = useAgentAccounts(agentId);
  const [chosen, setChosen] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (unconnected.length === 0) {
    return <p className='text-xs text-muted-foreground'>Every account of yours is connected to it.</p>;
  }
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (chosen === '') {
      setProblem('Choose an account to connect.');
      return;
    }
    setBusy(true);
    void writeProblem(
      (async (): Promise<void> => {
        await connectAccount(client, agentId, chosen);
        await mutate();
        setChosen('');
      })(),
      'The account could not be connected.',
    ).then((found) => {
      setProblem(found);
      setBusy(false);
      return found;
    });
  };
  return (
    <form aria-label='Connect an account' className='flex flex-wrap items-end gap-2' onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={id}>Account</Label>
        <select
          id={id}
          className='rounded-md border bg-background px-2 py-1 text-sm'
          value={chosen}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        >
          <option value=''>Choose one of your accounts</option>
          {unconnected.map((account) => (
            <option key={account.id} value={account.id}>
              {accountTitle(account)}
            </option>
          ))}
        </select>
      </div>
      <Button type='submit' size='sm' disabled={busy}>
        Connect
      </Button>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/** Which accounts the agent uses, one sentence: at each provider with connections, only those. */
export function usesAccounts(connected: readonly AgentAccount[]): string {
  const providers = [...new Set(connected.map(({ provider }) => provider))];
  if (providers.length === 0) {
    return 'It uses its user’s accounts, at each provider the one last signed in with.';
  }
  const names = providers.map(providerName).join(', ');
  return `At ${names} it uses only the accounts connected here; elsewhere its user’s account last signed in with.`;
}

/** The agent's connections and, for the user it acts as, their accounts to connect. */
function AccountsOf({ agentId, ownerId }: { agentId: string; ownerId: string | null }): ReactElement {
  const { data: user } = useUser();
  const connected = useAgentAccounts(agentId);
  const mine = useOutsideAccounts();
  const error = connected.error ?? mine.error;
  if (error !== undefined) {
    return (
      <LoadProblem
        what='the agent’s accounts'
        error={error}
        onRetry={async () => {
          await Promise.all([connected.mutate(), mine.mutate()]);
        }}
      />
    );
  }
  if (user === undefined || connected.data === undefined || mine.data === undefined) {
    return <ListStatus loading>No accounts connected.</ListStatus>;
  }
  const links = connected.data;
  const accounts = mine.data;
  const isItsUser = ownerId !== null && ownerId === user.id;
  const unconnected = accounts.filter(({ id }) => !links.some(({ identity_id: identityId }) => identityId === id));
  return (
    <div className='grid gap-4'>
      <p className='text-sm'>{usesAccounts(links)}</p>
      {links.length === 0 ? (
        <ListStatus loading={false}>No accounts connected.</ListStatus>
      ) : (
        <ul aria-label='Connected accounts' className='divide-y rounded-md border'>
          {links.map((link) => (
            <ConnectionRow
              key={link.id}
              agentId={agentId}
              connection={link}
              account={accounts.find(({ id }) => id === link.identity_id)}
            />
          ))}
        </ul>
      )}
      {isItsUser ? (
        <ConnectForm agentId={agentId} unconnected={unconnected} />
      ) : (
        <p className='text-xs text-muted-foreground'>{NOT_ITS_USER}</p>
      )}
      <p className='text-xs text-muted-foreground'>
        A paused or unlinked account stays connected and its tools are refused there, until the connection is removed.
        Pausing stops new use; a token already handed out stays good at the provider until it expires.
      </p>
    </div>
  );
}

/**
 * The outside accounts (Google, Microsoft...) an agent uses. Without any, it uses its user's, the one
 * last signed in with; connect one or more and at their provider it uses no other. A server without
 * outside accounts says so, and nothing is asked of it until its extensions are known.
 */
export function AgentAccounts({ agentId, ownerId }: { agentId: string; ownerId: string | null }): ReactElement | null {
  const { data: extensions } = useServerExtensions();
  if (extensions === undefined) {
    return null;
  }
  if (!extensions.some(({ name }) => name === OUTSIDE_ACCOUNTS_EXTENSION)) {
    return <p className='text-sm text-muted-foreground'>{NO_ACCOUNTS_SERVER}</p>;
  }
  return <AccountsOf agentId={agentId} ownerId={ownerId} />;
}
