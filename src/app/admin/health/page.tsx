// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { JSX } from 'react';
import { useRole } from 'zephyrex';
import { ApiError } from 'zephyrex/api';
import { SidebarPage } from 'zephyrex/components/appwrapper/src/SidebarPage';
import { useLiveness, useReadiness } from 'zephyrex/hooks/api';
import { Badge } from 'zephyrex/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from 'zephyrex/ui/card';

const HEALTHY = new Set(['ok', 'ready']);

const stateBadgeVariant = (status: string | undefined): 'default' | 'destructive' | 'secondary' => {
  if (status === undefined) {
    return 'secondary';
  }
  return HEALTHY.has(status) ? 'default' : 'destructive';
};

/**
 * A probe's badge: a server without the route (404) leaves it unavailable, and one that keeps it from
 * this user (401 or 403: readiness is the server's root account's) says so; neither is a failure.
 */
const probeLabel = (error: Error | undefined, status: string | undefined): string => {
  if (error instanceof ApiError && error.isNotFound()) {
    return 'UNAVAILABLE';
  }
  if (error instanceof ApiError && (error.isForbidden() || error.isUnauthorized())) {
    return 'NEEDS AN ADMINISTRATOR';
  }
  if (error !== undefined) {
    return 'ERROR';
  }
  return status ?? '...';
};

/** Readiness and its problems, which name internal providers: asked and shown only for ROOT. */
function Readiness(): JSX.Element {
  const readiness = useReadiness();
  // SWR types its error as any: narrow it here, where it is read.
  const error = readiness.error instanceof Error ? readiness.error : undefined;
  const status = readiness.data?.status;
  const problems = readiness.data?.problems ?? [];
  return (
    <>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-sm font-medium'>/v1/health/readiness</CardTitle>
          <Badge variant={stateBadgeVariant(status)}>{probeLabel(error, status)}</Badge>
        </CardHeader>
        <CardContent className='text-xs text-muted-foreground'>Readiness with hysteresis</CardContent>
      </Card>
      <Card className='md:col-span-2'>
        <CardHeader>
          <CardTitle>Readiness problems</CardTitle>
        </CardHeader>
        <CardContent>
          {problems.length > 0 ? (
            <ul className='space-y-2'>
              {problems.map((problem) => (
                <li key={problem} className='font-mono text-sm'>
                  {problem}
                </li>
              ))}
            </ul>
          ) : (
            <p className='text-sm text-muted-foreground'>No problems reported.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function HealthPage(): JSX.Element {
  const liveness = useLiveness();
  const { isRoot } = useRole();
  const status = liveness.data?.status;

  return (
    <SidebarPage title='Health & Readiness'>
      <div className='grid grid-cols-1 gap-4 p-4 md:grid-cols-2'>
        <Card>
          <CardHeader className='flex flex-row items-center justify-between'>
            <CardTitle className='text-sm font-medium'>/healthz</CardTitle>
            <Badge variant={stateBadgeVariant(status)}>{liveness.error === undefined ? (status ?? '...') : 'ERROR'}</Badge>
          </CardHeader>
          <CardContent className='text-xs text-muted-foreground'>K8s liveness probe</CardContent>
        </Card>
        {isRoot ? <Readiness /> : null}
      </div>
    </SidebarPage>
  );
}
