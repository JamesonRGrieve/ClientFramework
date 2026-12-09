// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { ApiError, StaleWriteError, useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { PageHeader } from 'zephyrex/ui/page-header';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  createServiceProvider,
  deleteServiceProvider,
  EMPTY_FIELDS,
  fieldsOf,
  METADATA_ENDPOINT,
  samlProblem,
  type ServiceProvider,
  type ServiceProviderFields,
  setServiceProvidersEnabled,
  updateServiceProvider,
  useServiceProviders,
} from './samlProviderApi';
import { ServiceProviderForm } from './ServiceProviderForm';

const HTTP_FORBIDDEN = 403;

export const CHANGED = 'It changed since you loaded it. It is shown as it is now: try again if you still want to.';
export const CHANGED_ANY =
  'One of them changed since you loaded it, so none was changed. Try again on the list as it is now.';

/** Why a write failed, a stale one included. */
function writeProblemOf<E>(error: E, fallback: string): string {
  return error instanceof StaleWriteError ? CHANGED : samlProblem(error, fallback);
}

/** One registered SP: selectable for a batch change, editable in place, deletable once confirmed. */
function ProviderRow({
  sp,
  selected,
  onSelect,
  onChanged,
}: {
  sp: ServiceProvider;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onChanged: () => Promise<unknown>;
}): ReactElement {
  const client = useClient();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (fields: ServiceProviderFields): Promise<string | null> => {
    try {
      await updateServiceProvider(client, sp, fields);
      setEditing(false);
      return null;
    } catch (error) {
      return writeProblemOf(error, 'The service provider could not be saved.');
    } finally {
      await onChanged();
    }
  };

  const remove = (): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        await deleteServiceProvider(client, sp);
      } catch (error) {
        setProblem(writeProblemOf(error, 'The service provider could not be deleted.'));
      } finally {
        setPending(false);
        setConfirming(false);
        await onChanged();
      }
    })();
  };

  return (
    <li className='grid gap-2 p-4 text-sm'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <label className='flex items-start gap-3'>
          <input
            type='checkbox'
            className='mt-1 size-4 accent-primary'
            aria-label={`Select ${sp.name}`}
            checked={selected}
            onChange={(event) => onSelect(event.target.checked)}
          />
          <span className='grid gap-0.5'>
            <span className='font-medium'>
              {sp.name}
              {sp.enabled ? '' : ' (off)'}
            </span>
            <span className='break-all font-mono text-muted-foreground'>{sp.entity_id}</span>
            <span className='text-muted-foreground'>
              {sp.acs_urls.length === 1 ? '1 ACS URL' : `${String(sp.acs_urls.length)} ACS URLs`}
              {sp.certificate === null || sp.certificate === undefined ? '' : ' · certificate'}
              {sp.allow_idp_initiated ? ' · IdP-initiated' : ''}
            </span>
          </span>
        </label>
        {!editing && !confirming && (
          <div className='flex gap-2'>
            <Button size='sm' variant='outline' aria-label={`Edit ${sp.name}`} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button size='sm' variant='outline' aria-label={`Delete ${sp.name}`} onClick={() => setConfirming(true)}>
              Delete
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <ServiceProviderForm
          initial={fieldsOf(sp)}
          label={`Edit ${sp.name}`}
          submitLabel='Save'
          onSave={save}
          onCancel={() => setEditing(false)}
        />
      )}
      {confirming && (
        <div role='alertdialog' aria-label={`Delete ${sp.name}?`} className='grid gap-2 rounded-md border p-3'>
          <p>{sp.name} can no longer sign anyone in through this server. It can’t be brought back.</p>
          <div className='flex gap-2'>
            <Button size='sm' variant='destructive' disabled={pending} onClick={remove}>
              Delete it
            </Button>
            <Button size='sm' variant='outline' disabled={pending} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </div>
        </div>
      )}
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/**
 * The operator's (ROOT's) SAML service providers: the apps this server signs users in to as a SAML
 * identity provider. Register, edit and delete one, or turn several on or off at once.
 */
export function ServiceProvidersPage(): ReactElement {
  const client = useClient();
  const providers = useServiceProviders();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const listed = providers.data ?? [];
  const chosen = listed.filter((sp) => selected.has(sp.id));
  const forbidden = providers.error instanceof ApiError && providers.error.status === HTTP_FORBIDDEN;

  const select = (id: string, on: boolean): void => {
    const next = new Set(selected);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelected(next);
  };

  const turn = (enabled: boolean): void => {
    // at(0), not destructuring: an empty selection is possible whatever the index-access setting.
    const first = chosen.at(0);
    if (first === undefined) {
      return;
    }
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        await setServiceProvidersEnabled(client, [first, ...chosen.slice(1)], enabled);
        setSelected(new Set());
      } catch (error) {
        setProblem(error instanceof StaleWriteError ? CHANGED_ANY : samlProblem(error, 'Nothing was changed.'));
      } finally {
        setPending(false);
        await providers.mutate();
      }
    })();
  };

  const register = async (fields: ServiceProviderFields): Promise<string | null> => {
    try {
      await createServiceProvider(client, fields);
      setAdding(false);
      await providers.mutate();
      return null;
    } catch (error) {
      return samlProblem(error, 'The service provider could not be registered.');
    }
  };

  return (
    <div className='grid gap-6 p-4'>
      <PageHeader
        title='SAML service providers'
        description='The apps this server signs people in to, as their SAML identity provider.'
      />
      <p className='text-sm'>
        Give each service provider this server’s{' '}
        <a className='underline' href={client.url(METADATA_ENDPOINT)}>
          identity provider metadata
        </a>
        .
      </p>
      <Card>
        <CardHeader>
          <CardTitle>Registered</CardTitle>
          <CardDescription>Select several to turn them on or off together.</CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {forbidden && <ProblemText>{samlProblem(providers.error, '')}</ProblemText>}
          {providers.error !== undefined && !forbidden && (
            <LoadProblem what='the service providers' error={providers.error} onRetry={providers.mutate} />
          )}
          {providers.error === undefined && listed.length === 0 && (
            <ListStatus loading={providers.isLoading}>No service providers are registered.</ListStatus>
          )}
          {listed.length > 0 && (
            <>
              <div className='flex flex-wrap items-center gap-2'>
                <Button size='sm' variant='outline' disabled={pending || chosen.length === 0} onClick={() => turn(true)}>
                  Turn on
                </Button>
                <Button size='sm' variant='outline' disabled={pending || chosen.length === 0} onClick={() => turn(false)}>
                  Turn off
                </Button>
                <span className='text-sm text-muted-foreground'>{String(chosen.length)} selected</span>
              </div>
              <ul aria-label='Service providers' className='divide-y rounded-md border'>
                {listed.map((sp) => (
                  <ProviderRow
                    key={sp.id}
                    sp={sp}
                    selected={selected.has(sp.id)}
                    onSelect={(on) => select(sp.id, on)}
                    onChanged={providers.mutate}
                  />
                ))}
              </ul>
            </>
          )}
          <ProblemText>{problem}</ProblemText>
        </CardContent>
      </Card>
      {!forbidden &&
        (adding ? (
          <Card>
            <CardHeader>
              <CardTitle>Register a service provider</CardTitle>
            </CardHeader>
            <CardContent>
              <ServiceProviderForm
                initial={EMPTY_FIELDS}
                label='Register a service provider'
                submitLabel='Register'
                onSave={register}
                onCancel={() => setAdding(false)}
              />
            </CardContent>
          </Card>
        ) : (
          <div>
            <Button type='button' onClick={() => setAdding(true)}>
              Register a service provider
            </Button>
          </div>
        ))}
    </div>
  );
}
