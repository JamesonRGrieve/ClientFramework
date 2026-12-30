// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { JSX } from 'react';
import { SidebarPage } from 'zephyrex/components/appwrapper/src/SidebarPage';
import { useAbilities, useExtensions } from 'zephyrex/hooks/api';
import { Card, CardContent, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from 'zephyrex/ui/table';

/**
 * Read-only catalog of installed framework extensions and their abilities,
 * sourced from /v1/extension and /v1/ability (BLL_Extensions on the server).
 *
 * Note: this is the *server* extension registry, distinct from the *client*
 * extension manifest system in src/extensions/. The names collide; the
 * concepts are orthogonal — server extensions add backend capabilities,
 * client extensions add UI/middleware injection points.
 */
export default function ExtensionsCatalogPage(): JSX.Element {
  const extensions = useExtensions();
  const abilities = useAbilities();
  const extensionNames = new Map((extensions.data?.items ?? []).map((ext) => [ext.id, ext.name]));

  return (
    <SidebarPage title='Extension Catalog'>
      <div className='space-y-4 p-4'>
        <Card>
          <CardHeader>
            <CardTitle>Installed extensions ({extensions.data?.total ?? extensions.data?.items.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent>
            {extensions.error ? (
              <p className='text-sm text-destructive'>Failed to load: {extensions.error.message}</p>
            ) : extensions.data === undefined ? (
              <p className='text-sm text-muted-foreground'>Loading the extensions…</p>
            ) : extensions.data.items.length === 0 ? (
              <p className='text-sm text-muted-foreground'>No extensions reported.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Friendly name</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {extensions.data.items.map((ext) => (
                    <TableRow key={ext.id}>
                      <TableCell className='font-mono'>{ext.name}</TableCell>
                      <TableCell>{ext.friendly_name ?? '—'}</TableCell>
                      <TableCell className='max-w-md truncate' title={ext.description ?? ''}>
                        {ext.description ?? '—'}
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
            <CardTitle>Abilities ({abilities.data?.total ?? abilities.data?.items.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent>
            {abilities.error ? (
              <p className='text-sm text-destructive'>Failed to load: {abilities.error.message}</p>
            ) : abilities.data === undefined ? (
              <p className='text-sm text-muted-foreground'>Loading the abilities…</p>
            ) : abilities.data.items.length === 0 ? (
              <p className='text-sm text-muted-foreground'>No abilities reported.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Extension</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Friendly name</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {abilities.data.items.map((ability) => (
                    <TableRow key={ability.id}>
                      <TableCell className='font-mono text-xs'>
                        {extensionNames.get(ability.extension_id) ?? ability.extension_id}
                      </TableCell>
                      <TableCell className='font-mono'>{ability.name}</TableCell>
                      <TableCell>{ability.friendly_name ?? '—'}</TableCell>
                      <TableCell className='max-w-md truncate' title={ability.description ?? ''}>
                        {ability.description ?? '—'}
                      </TableCell>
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
