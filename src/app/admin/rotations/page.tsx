// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type JSX, type ReactNode, useId, useState } from 'react';
import { useRole } from 'zephyrex';
import { ApiError } from 'zephyrex/api';
import { SidebarPage } from 'zephyrex/components/appwrapper/src/SidebarPage';
import { useRotationProviderInstances, useRotations } from 'zephyrex/hooks/api';
import { Badge } from 'zephyrex/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { Label } from 'zephyrex/ui/label';
import { Switch } from 'zephyrex/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from 'zephyrex/ui/table';

const HTTP_FORBIDDEN = 403;

/** A list's load failure; the server refuses deleted rows to anyone but ROOT. */
function LoadError({ error }: { error: Error }): JSX.Element {
  const refused = error instanceof ApiError && error.status === HTTP_FORBIDDEN;
  return (
    <p role='alert' className='text-sm text-destructive'>
      {refused ? 'Only the root account can read deleted rows.' : `Failed to load: ${error.message}`}
    </p>
  );
}

/** The row's first cell: its text, with a Deleted badge when the row was soft-deleted. */
function FirstCell({ deletedAt, children }: { deletedAt: string | null | undefined; children: ReactNode }): JSX.Element {
  return (
    <TableCell>
      {children}
      {deletedAt === undefined || deletedAt === null ? null : (
        <Badge variant='outline' className='ml-2' title={`Deleted ${deletedAt}`}>
          Deleted
        </Badge>
      )}
    </TableCell>
  );
}

const deletedRow = (deletedAt: string | null | undefined): string | undefined =>
  deletedAt === undefined || deletedAt === null ? undefined : 'text-muted-foreground';

export default function RotationsPage(): JSX.Element {
  const { isRoot } = useRole();
  const [showDeleted, setShowDeleted] = useState(false);
  // Only ROOT may ask for deleted rows; the switch shows to ROOT alone.
  const includeDeleted = isRoot && showDeleted;
  const rotations = useRotations({ includeDeleted });
  const members = useRotationProviderInstances({ includeDeleted });
  const switchId = useId();
  const rotationItems = rotations.data?.items ?? [];
  const memberItems = members.data?.items ?? [];

  return (
    <SidebarPage title='Rotations'>
      <div className='space-y-4 p-4'>
        {isRoot ? (
          <div className='flex items-center gap-2'>
            <Switch id={switchId} checked={showDeleted} onCheckedChange={setShowDeleted} />
            <Label htmlFor={switchId}>Show deleted</Label>
          </div>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>Rotation rules ({rotations.data?.total ?? rotationItems.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {rotations.error instanceof Error ? (
              <LoadError error={rotations.error} />
            ) : rotationItems.length === 0 ? (
              <p className='text-sm text-muted-foreground'>No rotations defined.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Strategy</TableHead>
                    <TableHead>Sticky TTL (s)</TableHead>
                    <TableHead>Cooldown (s)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rotationItems.map((rotation) => (
                    <TableRow key={rotation.id} className={deletedRow(rotation.deleted_at)}>
                      <FirstCell deletedAt={rotation.deleted_at}>{rotation.name}</FirstCell>
                      <TableCell className='font-mono text-xs'>{rotation.strategy}</TableCell>
                      <TableCell>{rotation.sticky_ttl_seconds ?? '—'}</TableCell>
                      <TableCell>{rotation.cooldown_seconds ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Member instances ({members.data?.total ?? memberItems.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {members.error instanceof Error ? (
              <LoadError error={members.error} />
            ) : memberItems.length === 0 ? (
              <p className='text-sm text-muted-foreground'>No memberships.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Rotation</TableHead>
                    <TableHead>Provider instance</TableHead>
                    <TableHead>Weight</TableHead>
                    <TableHead>Priority</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {memberItems.map((membership) => (
                    <TableRow key={membership.id} className={deletedRow(membership.deleted_at)}>
                      <FirstCell deletedAt={membership.deleted_at}>
                        <span className='font-mono text-xs'>{membership.rotation_id}</span>
                      </FirstCell>
                      <TableCell className='font-mono text-xs'>{membership.provider_instance_id}</TableCell>
                      <TableCell>{membership.weight ?? '—'}</TableCell>
                      <TableCell>{membership.priority ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </SidebarPage>
  );
}
