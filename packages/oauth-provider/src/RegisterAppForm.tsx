// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { useClient } from 'zephyrex';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type ApplicationType,
  type ClientRegistered,
  clientProblem,
  MAX_CLIENT_NAME,
  MAX_REDIRECT_URIS,
  registerClient,
  useSupportedScopes,
} from './clientsApi';
import { describeScope, OPENID_SCOPE } from './oauthProviderApi';

/** The redirect URIs as typed, one a line, blank lines dropped. */
const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/**
 * Registers an OAuth client (an app that signs people in with this server). A web app keeps a
 * secret, shown once; a native app is public and proves itself with PKCE alone.
 */
export function RegisterAppForm({ onRegistered }: { onRegistered: (registered: ClientRegistered) => void }): ReactElement {
  const client = useClient();
  const { data: supported = [] } = useSupportedScopes();
  const ids = { name: useId(), uris: useId(), type: useId(), confidential: useId() };
  const [name, setName] = useState('');
  const [uris, setUris] = useState('');
  const [type, setType] = useState<ApplicationType>('web');
  const [confidential, setConfidential] = useState(true);
  const [scopes, setScopes] = useState<readonly string[]>([OPENID_SCOPE]);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const redirects = linesOf(uris);
    if (name.trim() === '' || name.trim().length > MAX_CLIENT_NAME) {
      setProblem(`Name the app (at most ${String(MAX_CLIENT_NAME)} characters): people see it when it asks.`);
      return;
    }
    if (redirects.length === 0 || redirects.length > MAX_REDIRECT_URIS) {
      setProblem(`Give 1 to ${String(MAX_REDIRECT_URIS)} redirect URIs, one a line.`);
      return;
    }
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        const registered = await registerClient(client, {
          name: name.trim(),
          redirect_uris: redirects,
          application_type: type,
          is_confidential: type === 'web' && confidential,
          allowed_scopes: [...scopes],
        });
        setName('');
        setUris('');
        onRegistered(registered);
      } catch (error) {
        setProblem(clientProblem(error, 'The app could not be registered.'));
      } finally {
        setPending(false);
      }
    })();
  };

  return (
    // noValidate: the form's own checks say what's wrong, in the server's terms.
    <form aria-label='Register an app' className='grid gap-3' noValidate onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.name}>App name</Label>
        <Input id={ids.name} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.uris}>Redirect URIs (one a line)</Label>
        <textarea
          id={ids.uris}
          rows={3}
          className='rounded-md border bg-background px-3 py-2 font-mono text-sm'
          value={uris}
          onChange={(event) => setUris(event.target.value)}
        />
      </div>
      <div className='flex flex-wrap items-center gap-4'>
        <div className='flex items-center gap-2'>
          <Label htmlFor={ids.type}>Kind</Label>
          <select
            id={ids.type}
            className='h-9 rounded-md border bg-background px-2 text-sm'
            value={type}
            onChange={(event) => setType(event.target.value === 'native' ? 'native' : 'web')}
          >
            <option value='web'>Web app</option>
            <option value='native'>Native or mobile app</option>
          </select>
        </div>
        <div className='flex items-center gap-2'>
          <input
            id={ids.confidential}
            type='checkbox'
            className='size-4 accent-primary'
            checked={type === 'web' && confidential}
            disabled={type === 'native'}
            onChange={(event) => setConfidential(event.target.checked)}
          />
          <Label htmlFor={ids.confidential}>Keeps a secret (server-side)</Label>
        </div>
      </div>
      {supported.length > 0 && (
        <fieldset className='grid gap-1'>
          <legend className='mb-1 text-sm font-medium'>What it may ask for</legend>
          {supported.map((scope) => (
            <label key={scope} className='flex items-center gap-2 text-sm'>
              <input
                type='checkbox'
                className='size-4 accent-primary'
                checked={scopes.includes(scope)}
                onChange={(event) =>
                  setScopes(event.target.checked ? [...scopes, scope] : scopes.filter((kept) => kept !== scope))
                }
              />
              {describeScope(scope)} <span className='text-muted-foreground'>({scope})</span>
            </label>
          ))}
        </fieldset>
      )}
      <div>
        <Button type='submit' disabled={pending}>
          Register
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}
