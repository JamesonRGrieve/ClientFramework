// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import Link from 'next/link.js';
import { type ReactElement, useId, useMemo, useState } from 'react';
import { Button } from '../../../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../../components/ui/card';
import { LoadProblem } from '../../../../components/ui/load-problem';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../components/ui/table';
import { providerLabel } from '../../providerScope';
import {
  abilityLabel,
  chooseConnection,
  type ConnectionSelection,
  NO_CONNECTION_SELECTION,
  scopeConnections,
} from './connectionsModel';
import { type ConnectionsPart, useConnections } from './useConnections';

const ANY = '';

interface LevelOption {
  id: string;
  label: string;
}

/** One level of the narrowing: a labelled choice of what the levels above allow, or any. */
function Level({
  label,
  anyLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  anyLabel: string;
  value: string | null;
  options: readonly LevelOption[];
  onChange: (id: string | null) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className='grid gap-1'>
      <label htmlFor={id} className='text-sm font-medium'>
        {label}
      </label>
      <select
        id={id}
        className='w-full rounded-md border bg-background px-3 py-2 text-sm'
        value={value ?? ANY}
        onChange={(event) => {
          onChange(event.target.value === ANY ? null : event.target.value);
        }}
      >
        <option value={ANY}>{anyLabel}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** What a part shows while a read behind it has not answered, or failed. */
const NOT_KNOWN = 'Not known yet';

const listed = (labels: readonly string[], none: string): string => (labels.length === 0 ? none : labels.join(', '));

const NOT_SHOWN = 'None you can see';

/** The reads a section's rows are found through, whatever is chosen. */
const SCOPE_PARTS: readonly ConnectionsPart[] = ['providerExtensions', 'providerAbilities', 'instances', 'members'];
const PROVIDER_PARTS: readonly ConnectionsPart[] = ['providers', ...SCOPE_PARTS];
const ROTATION_PARTS: readonly ConnectionsPart[] = ['rotations', ...SCOPE_PARTS];

/**
 * The services the app connects to, in three parts: which providers serve which extensions and
 * abilities, the user's provider instances, and the user's rotations of them. Narrow from an
 * extension, to one of its abilities, to an instance offering it, to a rotation it is in.
 */
export function Connections(): ReactElement {
  const { catalog, answered, loading, problems } = useConnections();
  const known = (parts: readonly ConnectionsPart[]): boolean => parts.every((part) => answered.has(part));
  /** `text` once every read in `parts` has answered; until then, that it isn't known. */
  const once = (parts: readonly ConnectionsPart[], text: string): string => (known(parts) ? text : NOT_KNOWN);
  const [choice, setChoice] = useState<ConnectionSelection>(NO_CONNECTION_SELECTION);
  // Each render settles the choice against what has loaded, so a choice made before a read answers is kept.
  const selection = useMemo(() => chooseConnection(catalog, choice, {}), [catalog, choice]);
  const scoped = useMemo(() => scopeConnections(catalog, selection), [catalog, selection]);
  const choose = (change: Partial<ConnectionSelection>): void => {
    setChoice(chooseConnection(catalog, selection, change));
  };
  const narrowed = Object.values(selection).some((value) => value !== null);
  const extensionName = new Map(catalog.extensions.map((extension) => [extension.id, extension.name]));

  return (
    <div className='grid gap-4'>
      {problems.map((problem) => (
        <LoadProblem key={problem.what} what={problem.what} onRetry={problem.retry} />
      ))}
      <Card>
        <CardHeader>
          <CardTitle>Narrow down</CardTitle>
          <CardDescription>
            Each choice offers only what the one before it allows: an extension, one of its abilities, an instance whose
            provider offers it, then a rotation that instance is in.
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
          <Level
            label='Extension'
            anyLabel='All extensions'
            value={selection.extensionId}
            options={scoped.options.extensions.map((extension) => ({ id: extension.id, label: extension.name }))}
            onChange={(extensionId) => {
              choose({ extensionId });
            }}
          />
          <Level
            label='Ability'
            anyLabel='All abilities'
            value={selection.abilityId}
            options={scoped.options.abilities.map((ability) => ({ id: ability.id, label: abilityLabel(ability) }))}
            onChange={(abilityId) => {
              choose({ abilityId });
            }}
          />
          <Level
            label='Provider instance'
            anyLabel='All instances'
            value={selection.instanceId}
            options={scoped.options.instances.map((instance) => ({ id: instance.id, label: instance.name }))}
            onChange={(instanceId) => {
              choose({ instanceId });
            }}
          />
          <Level
            label='Rotation'
            anyLabel='All rotations'
            value={selection.rotationId}
            options={scoped.options.rotations.map((rotation) => ({ id: rotation.id, label: rotation.name }))}
            onChange={(rotationId) => {
              choose({ rotationId });
            }}
          />
          {narrowed && (
            <div className='sm:col-span-2 lg:col-span-4'>
              <Button
                variant='outline'
                onClick={() => {
                  setChoice(NO_CONNECTION_SELECTION);
                }}
              >
                Show everything
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      {loading && (
        <p role='status' className='text-sm text-muted-foreground'>
          Loading the connections…
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Extensions and providers</CardTitle>
          <CardDescription>
            The providers that can serve these extensions, and the abilities each one offers.
          </CardDescription>
        </CardHeader>
        <CardContent className='overflow-x-auto'>
          {scoped.providers.length === 0 ? (
            <p className='text-sm text-muted-foreground'>{once(PROVIDER_PARTS, 'No provider serves this.')}</p>
          ) : (
            <Table aria-label='Providers'>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Extensions</TableHead>
                  <TableHead>Abilities</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoped.providers.map(({ provider, extensions, abilities }) => (
                  <TableRow key={provider.id}>
                    <TableCell className='font-medium'>{providerLabel(provider)}</TableCell>
                    <TableCell>
                      {listed(
                        extensions.map((extension) => extension.name),
                        once(['extensions', 'providerExtensions'], NOT_SHOWN),
                      )}
                    </TableCell>
                    <TableCell>
                      {listed(
                        abilities.map((ability) => abilityLabel(ability)),
                        once(['abilities', 'providerExtensions', 'providerAbilities'], NOT_SHOWN),
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Provider instances you can use</CardTitle>
          <CardDescription>
            Connections to those providers, yours or shared with you. Open one to see its settings, or{' '}
            <Link href='/provider' className='underline underline-offset-2'>
              add one
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className='overflow-x-auto'>
          {scoped.instances.length === 0 ? (
            <p className='text-sm text-muted-foreground'>{once(SCOPE_PARTS, 'No provider instance you can use is here.')}</p>
          ) : (
            <Table aria-label='Provider instances'>
              <TableHeader>
                <TableRow>
                  <TableHead>Instance</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Status</TableHead>
                  {selection.abilityId !== null && <TableHead>Ability</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoped.instances.map(({ instance, provider, abilityOn }) => (
                  <TableRow key={instance.id}>
                    <TableCell className='font-medium'>
                      <Link href={`/provider/${encodeURIComponent(instance.id)}`} className='underline underline-offset-2'>
                        {instance.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {provider === null ? once(['providers'], 'A provider you can no longer see') : providerLabel(provider)}
                    </TableCell>
                    <TableCell>{instance.model_name ?? 'The provider’s default'}</TableCell>
                    <TableCell>{instance.enabled === false ? 'Turned off' : 'On'}</TableCell>
                    {abilityOn !== null && (
                      <TableCell>{abilityOn ? 'On for it' : once(['instanceAbilities'], 'Off for it')}</TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Rotations you can use</CardTitle>
          <CardDescription>Instances taken in turn for the work they share.</CardDescription>
        </CardHeader>
        <CardContent className='overflow-x-auto'>
          {scoped.rotations.length === 0 ? (
            <p className='text-sm text-muted-foreground'>
              {once(ROTATION_PARTS, 'No rotation you can use takes these in.')}
            </p>
          ) : (
            <Table aria-label='Rotations'>
              <TableHeader>
                <TableRow>
                  <TableHead>Rotation</TableHead>
                  <TableHead>Extension</TableHead>
                  <TableHead>Instances</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoped.rotations.map(({ rotation, instances }) => (
                  <TableRow key={rotation.id}>
                    <TableCell className='font-medium'>
                      {rotation.name}
                      {rotation.description !== undefined &&
                        rotation.description !== null &&
                        rotation.description !== '' && (
                          <span className='block text-xs text-muted-foreground'>{rotation.description}</span>
                        )}
                    </TableCell>
                    <TableCell>
                      {rotation.extension_id === undefined || rotation.extension_id === null
                        ? 'Any'
                        : (extensionName.get(rotation.extension_id) ??
                          once(['extensions'], 'An extension you can no longer see'))}
                    </TableCell>
                    <TableCell>
                      {listed(
                        instances.map((instance) => instance.name),
                        once(['instances', 'members'], 'No instance you can see'),
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
