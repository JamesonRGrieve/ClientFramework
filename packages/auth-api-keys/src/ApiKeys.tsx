'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useCallback, useId, useState } from 'react';
import { GuardedConflict, StaleWriteError, useClient, useGuardedSave, useList, useStepUp, writeProblem } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { CopyButton } from 'zephyrex/ui/copy-button';
import { z } from 'zod';

export const API_KEYS_ENDPOINT = '/v1/auth/api-keys';

/** A key as listed: the server never returns the key itself after issuing it. */
export const ApiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  created_at: z.string(),
  expires_at: z.string().nullable().optional(),
  last_used_at: z.string().nullable().optional(),
  is_revoked: z.boolean().optional(),
  // The one record a key reaches (agent:<id>, made on that agent's page); none for a key that does all its user can.
  limited_to: z.string().nullable().optional(),
  // The row's version, sent back verbatim as If-Match on a revoke.
  updated_at: z.string().nullable().optional(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

/** A rotation refused because the key changed since it was read (412): nothing was replaced. */
export const STALE_KEY =
  'This key changed since you opened the page. It now shows as it stands: look again, then rotate it.';

/** Issue and rotate answer with the raw key, exactly once. */
export const IssuedKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  key: z.string(),
  expires_at: z.string().nullable().optional(),
});
export type IssuedKey = z.infer<typeof IssuedKeySchema>;

/** What a key limited to one record (`agent:<id>`) can do: ask that agent, and sign in nowhere. */
export const limitedNote = (limitedTo: string): string =>
  limitedTo.startsWith('agent:')
    ? 'Asks one agent only, as its X-API-Key header, and signs in nowhere else.'
    : `Reaches ${limitedTo} only, and signs in nowhere else.`;

const dateOr = (value: string | null | undefined, never: string): string =>
  value === null || value === undefined ? never : new Date(value).toLocaleDateString();

/** An `<input type=date>` value as the end of that day in the viewer's time zone, or none. */
export const expiryFromDate = (date: string): string | undefined =>
  date === '' ? undefined : new Date(`${date}T23:59:59`).toISOString();

function IssuedKeyNotice({ issued, onDone }: { issued: IssuedKey; onDone: () => void }): ReactElement {
  return (
    <div role='status' className='grid gap-2 rounded-md border border-primary p-4'>
      <p className='text-sm font-medium'>Copy the key for “{issued.name}” now. It will not be shown again.</p>
      <code className='break-all rounded bg-muted p-2 text-sm'>{issued.key}</code>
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
  apiKey,
  onRotate,
  onRevoke,
}: {
  apiKey: ApiKey;
  onRotate: (apiKey: ApiKey) => Promise<string | null>;
  onRevoke: (apiKey: ApiKey) => Promise<string | null>;
}): ReactElement {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const act = (action: (apiKey: ApiKey) => Promise<string | null>): void => {
    setPending(true);
    void (async (): Promise<void> => {
      setProblem(await action(apiKey));
      setPending(false);
    })();
  };

  return (
    <li className='grid gap-2 p-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <p className='font-medium'>{apiKey.name}</p>
          <p className='text-sm text-muted-foreground'>
            Created {dateOr(apiKey.created_at, '')} · last used {dateOr(apiKey.last_used_at, 'never')} · expires{' '}
            {dateOr(apiKey.expires_at, 'never')}
          </p>
          {typeof apiKey.limited_to === 'string' && (
            <p className='text-sm text-muted-foreground'>{limitedNote(apiKey.limited_to)}</p>
          )}
        </div>
        <div className='flex gap-2'>
          <Button
            size='sm'
            variant='outline'
            disabled={pending}
            aria-label={`Rotate ${apiKey.name}`}
            onClick={() => act(onRotate)}
          >
            Rotate
          </Button>
          <Button
            size='sm'
            variant='outline'
            disabled={pending}
            aria-label={`Revoke ${apiKey.name}`}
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

/** The signed-in user's API keys for programmatic access: issue, rotate and revoke. */
export function ApiKeys(): ReactElement {
  const nameId = useId();
  const expiryId = useId();
  const client = useClient();
  const { guard } = useStepUp();
  const keys = useList(API_KEYS_ENDPOINT, 'api_keys', ApiKeySchema);
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [issued, setIssued] = useState<IssuedKey | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const live = (keys.data ?? []).filter((apiKey) => apiKey.is_revoked !== true);
  const { mutate: refreshKeys } = keys;
  const revoke = useGuardedSave(
    useCallback(
      async (seen: ApiKey): Promise<void> => {
        await client.delete(`${API_KEYS_ENDPOINT}/${encodeURIComponent(seen.id)}`, seen);
        await refreshKeys();
      },
      [client, refreshKeys],
    ),
    ApiKeySchema,
  );

  const issue = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (name.trim() === '') {
      setProblem('Name the key so you can recognise it later.');
      return;
    }
    void (async (): Promise<void> => {
      try {
        const expiresAt = expiryFromDate(expiry);
        const body = { name: name.trim(), ...(expiresAt === undefined ? {} : { expires_at: expiresAt }) };
        // Issuing needs a recent sign-in: an older one signs in again in a dialog, then issues once more.
        setIssued(IssuedKeySchema.parse(await guard(async () => client.post(`${API_KEYS_ENDPOINT}/issue`, body))));
        setName('');
        setExpiry('');
        setProblem(null);
        await keys.mutate();
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'The key could not be issued.');
      }
    })();
  };

  const onRotate = async (apiKey: ApiKey): Promise<string | null> => {
    try {
      // Names the key as read (If-Match): a key changed meanwhile is not replaced from a stale view.
      setIssued(
        IssuedKeySchema.parse(await client.postGuarded(`${API_KEYS_ENDPOINT}/rotate`, { key_id: apiKey.id }, apiKey)),
      );
      await keys.mutate();
      return null;
    } catch (error) {
      if (error instanceof StaleWriteError) {
        await keys.mutate();
        return STALE_KEY;
      }
      return error instanceof Error ? error.message : 'The key could not be rotated.';
    }
  };

  // A revoke refused because the key changed first shows its conflict above the keys.
  const settleRevoke = async (revoking: Promise<boolean>): Promise<string | null> =>
    writeProblem(revoking, 'The key could not be revoked.');
  const onRevoke = async (apiKey: ApiKey): Promise<string | null> => settleRevoke(revoke.save(apiKey, {}));

  return (
    <Card>
      <CardHeader>
        <CardTitle>API keys</CardTitle>
        <CardDescription>
          Keys let scripts and other services call the API as you. Send one as a Bearer token.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        {issued !== null && <IssuedKeyNotice issued={issued} onDone={() => setIssued(null)} />}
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
        {keys.error !== undefined && <LoadProblem what='your keys' error={keys.error} onRetry={keys.mutate} />}
        {keys.error === undefined && live.length === 0 && (
          <ListStatus loading={keys.isLoading}>You have no API keys.</ListStatus>
        )}
        {live.length > 0 && (
          <ul aria-label='API keys' className='divide-y rounded-md border'>
            {live.map((apiKey) => (
              <KeyRow key={apiKey.id} apiKey={apiKey} onRotate={onRotate} onRevoke={onRevoke} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
