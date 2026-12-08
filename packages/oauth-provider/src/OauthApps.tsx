// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { StaleWriteError, useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type ClientRegistered,
  type ClientSecretRotated,
  clientProblem,
  deleteClient,
  type OauthClient,
  redirectUrisOf,
  rotateClientSecret,
  updateClient,
  useOauthClients,
} from './clientsApi';
import { RegisterAppForm } from './RegisterAppForm';
import { SecretOnce } from './SecretOnce';

const CHANGED = 'The app changed since you loaded it. It is shown as it is now: try again if you still want to.';

const kindOf = (app: OauthClient): string =>
  `${app.is_confidential ? 'Keeps a secret' : 'Public (PKCE)'} · ${app.application_type === 'native' ? 'native' : 'web'}`;

/** One registered app: its id, where it may send people back to, and what may be done to it. */
function AppRow({ app, onChanged }: { app: OauthClient; onChanged: () => Promise<unknown> }): ReactElement {
  const client = useClient();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [rotated, setRotated] = useState<ClientSecretRotated | null>(null);

  const act = (write: () => Promise<unknown>, failure: string): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        await write();
      } catch (error) {
        setProblem(error instanceof StaleWriteError ? CHANGED : clientProblem(error, failure));
      } finally {
        setConfirming(false);
        setPending(false);
        await onChanged();
      }
    })();
  };

  return (
    <li className='grid gap-2 p-4 text-sm'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div className='grid gap-0.5'>
          <p className='font-medium'>
            {app.name}
            {app.is_enabled ? '' : ' (off)'}
          </p>
          <p className='break-all font-mono text-muted-foreground'>{app.client_id}</p>
          <p className='text-muted-foreground'>{kindOf(app)}</p>
          <ul aria-label={`${app.name} redirect URIs`} className='list-disc pl-5'>
            {redirectUrisOf(app).map((uri) => (
              <li key={uri} className='break-all'>
                {uri}
              </li>
            ))}
          </ul>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button
            size='sm'
            variant='outline'
            disabled={pending}
            aria-label={`${app.is_enabled ? 'Turn off' : 'Turn on'} ${app.name}`}
            onClick={() => {
              act(async () => updateClient(client, app, { is_enabled: !app.is_enabled }), 'The app could not be changed.');
            }}
          >
            {app.is_enabled ? 'Turn off' : 'Turn on'}
          </Button>
          {app.is_confidential && (
            <Button
              size='sm'
              variant='outline'
              disabled={pending}
              aria-label={`New secret for ${app.name}`}
              onClick={() => {
                act(async () => {
                  setRotated(await rotateClientSecret(client, app));
                }, 'The secret could not be replaced.');
              }}
            >
              New secret
            </Button>
          )}
          {!confirming && (
            <Button size='sm' variant='outline' aria-label={`Delete ${app.name}`} onClick={() => setConfirming(true)}>
              Delete
            </Button>
          )}
        </div>
      </div>
      {confirming && (
        <div role='alertdialog' aria-label={`Delete ${app.name}?`} className='grid gap-2 rounded-md border p-3'>
          <p>
            {app.name} stops working at once: everyone signed in through it is signed out of it, and it can’t be brought
            back.
          </p>
          <div className='flex gap-2'>
            <Button
              size='sm'
              variant='destructive'
              disabled={pending}
              onClick={() => {
                act(async () => deleteClient(client, app), 'The app could not be deleted.');
              }}
            >
              Delete the app
            </Button>
            <Button size='sm' variant='outline' disabled={pending} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </div>
        </div>
      )}
      {rotated !== null && (
        <SecretOnce clientId={rotated.client_id} secret={rotated.client_secret} onDone={() => setRotated(null)} />
      )}
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/**
 * The OAuth apps the user registered with this server (every app, for the operator): register one,
 * turn one off (its tokens are revoked), replace a secret, or delete one. A secret is shown once.
 */
export function OauthApps(): ReactElement {
  const apps = useOauthClients();
  const [registered, setRegistered] = useState<ClientRegistered | null>(null);
  const listed = apps.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your OAuth apps</CardTitle>
        <CardDescription>Apps you registered to sign people in with this server.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        {apps.error !== undefined && <LoadProblem what='your apps' error={apps.error} onRetry={apps.mutate} />}
        {apps.error === undefined && listed.length === 0 && (
          <ListStatus loading={apps.isLoading}>You have registered no apps.</ListStatus>
        )}
        {listed.length > 0 && (
          <ul aria-label='Your apps' className='divide-y rounded-md border'>
            {listed.map((app) => (
              <AppRow key={app.id} app={app} onChanged={apps.mutate} />
            ))}
          </ul>
        )}
        {registered === null ? (
          <RegisterAppForm
            onRegistered={(made) => {
              setRegistered(made);
              void apps.mutate();
            }}
          />
        ) : (
          <SecretOnce clientId={registered.client_id} secret={registered.client_secret} onDone={() => setRegistered(null)} />
        )}
      </CardContent>
    </Card>
  );
}
