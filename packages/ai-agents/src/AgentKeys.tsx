// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useCallback, useId, useState } from 'react';
import {
  GuardedConflict,
  StaleWriteError,
  useClient,
  useGuardedSave,
  useServerExtensions,
  useStepUp,
  useZephyrexConfig,
  writeProblem,
} from 'zephyrex';
import { CopyButton } from 'zephyrex/ui/copy-button';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type AgentKey,
  AgentKeySchema,
  askPath,
  type IssuedAgentKey,
  issueAgentKey,
  KEYS_EXTENSION,
  revokeAgentKey,
  rotateAgentKey,
  useAgentKeys,
} from './agentKeysApi';

/** Said where the server issues no API keys, so no program can ask an agent. */
export const NO_KEYS_SERVER = 'This server issues no API keys, so no program can ask this agent.';
/** A rotation refused because the key changed since it was read (412): nothing was replaced. */
export const STALE_AGENT_KEY =
  'This key changed since you opened the page. It now shows as it stands: look again, then rotate it.';
const NAME_IT = 'Name the key so you can recognise it later.';

const dateOr = (value: string | null | undefined, never: string): string =>
  value === null || value === undefined ? never : new Date(value).toLocaleDateString();

/** An `<input type=date>` value as the end of that day in the viewer's time zone, or none. */
export const keyExpiry = (date: string): string | undefined =>
  date === '' ? undefined : new Date(`${date}T23:59:59`).toISOString();

/** The new key, shown once, with the call a program makes with it. */
function IssuedNotice({
  issued,
  askUrl,
  onDone,
}: {
  issued: IssuedAgentKey;
  askUrl: string;
  onDone: () => void;
}): ReactElement {
  return (
    <div role='status' className='grid gap-2 rounded-md border border-primary p-4'>
      <p className='text-sm font-medium'>Copy the key for “{issued.name}” now. It will not be shown again.</p>
      <code className='break-all rounded bg-muted p-2 text-sm'>{issued.key}</code>
      <p className='text-sm text-muted-foreground'>
        A program asks the agent with <code>POST {askUrl}</code>, the key as its <code>X-API-Key</code> header and{' '}
        <code>{'{"payload": "…"}'}</code> as the body. The key signs in nowhere else.
      </p>
      <div className='flex gap-2'>
        <CopyButton content={issued.key} label='Copy key' />
        <Button size='sm' variant='outline' onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function KeyRow({
  agentKey,
  onRotate,
  onRevoke,
}: {
  agentKey: AgentKey;
  onRotate: (agentKey: AgentKey) => Promise<string | null>;
  onRevoke: (agentKey: AgentKey) => Promise<string | null>;
}): ReactElement {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const act = (action: (agentKey: AgentKey) => Promise<string | null>): void => {
    setPending(true);
    void (async (): Promise<void> => {
      setProblem(await action(agentKey));
      setPending(false);
    })();
  };
  return (
    <li className='grid gap-2 p-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <p className='font-medium'>{agentKey.name}</p>
          <p className='text-sm text-muted-foreground'>
            Created {dateOr(agentKey.created_at, '')} · last used {dateOr(agentKey.last_used_at, 'never')} · expires{' '}
            {dateOr(agentKey.expires_at, 'never')}
          </p>
        </div>
        <div className='flex gap-2'>
          <Button
            size='sm'
            variant='outline'
            disabled={pending}
            aria-label={`Rotate ${agentKey.name}`}
            onClick={() => act(onRotate)}
          >
            Rotate
          </Button>
          <Button
            size='sm'
            variant='outline'
            disabled={pending}
            aria-label={`Revoke ${agentKey.name}`}
            onClick={() => act(onRevoke)}
          >
            Revoke
          </Button>
        </div>
      </div>
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** The user's own keys that let a program ask this agent alone, as them; others' keys to it aren't shown. */
function KeysOf({ agentId }: { agentId: string }): ReactElement {
  const nameId = useId();
  const expiryId = useId();
  const client = useClient();
  const { guard } = useStepUp();
  const askUrl = `${useZephyrexConfig().config.server.baseUrl}${askPath(agentId)}`;
  const { keys, error, isLoading, mutate } = useAgentKeys(agentId);
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [issued, setIssued] = useState<IssuedAgentKey | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const revoke = useGuardedSave(
    useCallback(
      async (seen: AgentKey): Promise<void> => {
        await revokeAgentKey(client, seen);
        await mutate();
      },
      [client, mutate],
    ),
    AgentKeySchema,
  );

  const issue = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (name.trim() === '') {
      setProblem(NAME_IT);
      return;
    }
    void (async (): Promise<void> => {
      try {
        // Issuing needs a recent sign-in: an older one signs in again in a dialog, then issues once more.
        setIssued(await guard(async () => issueAgentKey(client, agentId, name.trim(), keyExpiry(expiry))));
        setName('');
        setExpiry('');
        setProblem(null);
        await mutate();
      } catch (issueError) {
        setProblem(issueError instanceof Error ? issueError.message : 'The key could not be issued.');
      }
    })();
  };

  const onRotate = async (agentKey: AgentKey): Promise<string | null> => {
    try {
      setIssued(await rotateAgentKey(client, agentKey));
      await mutate();
      return null;
    } catch (rotateError) {
      if (rotateError instanceof StaleWriteError) {
        await mutate();
        return STALE_AGENT_KEY;
      }
      return rotateError instanceof Error ? rotateError.message : 'The key could not be rotated.';
    }
  };

  const settleRevoke = async (revoking: Promise<boolean>): Promise<string | null> =>
    writeProblem(revoking, 'The key could not be revoked.');
  const onRevoke = async (agentKey: AgentKey): Promise<string | null> => settleRevoke(revoke.save(agentKey, {}));

  return (
    <div className='grid gap-4'>
      {issued !== null && <IssuedNotice issued={issued} askUrl={askUrl} onDone={() => setIssued(null)} />}
      <form className='flex flex-wrap items-end gap-2' onSubmit={issue}>
        <div className='grid gap-1'>
          <Label htmlFor={nameId}>Key name</Label>
          <Input id={nameId} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className='grid gap-1'>
          <Label htmlFor={expiryId}>Expires (optional)</Label>
          <Input id={expiryId} type='date' value={expiry} onChange={(event) => setExpiry(event.target.value)} />
        </div>
        <Button type='submit'>Issue key</Button>
      </form>
      <ProblemText>{problem}</ProblemText>
      <GuardedConflict
        action={revoke}
        applyLabel='Revoke anyway'
        onResolve={(writing) => {
          void settleRevoke(writing).then(setProblem);
        }}
      />
      {error !== undefined && <LoadProblem what='your keys for this agent' error={error} onRetry={mutate} />}
      {error === undefined && (keys?.length ?? 0) === 0 && (
        <ListStatus loading={isLoading}>You have no keys for this agent.</ListStatus>
      )}
      {keys !== undefined && keys.length > 0 && (
        <ul aria-label='Your keys for this agent' className='divide-y rounded-md border'>
          {keys.map((agentKey) => (
            <KeyRow key={agentKey.id} agentKey={agentKey} onRotate={onRotate} onRevoke={onRevoke} />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The agent's keys: each lets a program ask this agent alone, as the user, and signs in nowhere
 * else. Only who may change the agent may hold one; the server refuses anyone else. A server
 * without API keys says so, and nothing is asked of it until its extensions are known.
 */
export function AgentKeys({ agentId }: { agentId: string }): ReactElement | null {
  const { data: extensions } = useServerExtensions();
  if (extensions === undefined) {
    return null;
  }
  if (!extensions.some(({ name }) => name === KEYS_EXTENSION)) {
    return <p className='text-sm text-muted-foreground'>{NO_KEYS_SERVER}</p>;
  }
  return <KeysOf agentId={agentId} />;
}
