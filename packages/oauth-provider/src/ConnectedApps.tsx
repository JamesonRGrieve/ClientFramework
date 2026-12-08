'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useCallback, useState } from 'react';
import { GuardedConflict, useClient, useGuardedSave, useList, writeProblem } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { describeScope, type Grant, GrantSchema, GRANTS_ENDPOINT, grantScopes } from './oauthProviderApi';

function GrantRow({ grant, onRevoke }: { grant: Grant; onRevoke: (grant: Grant) => Promise<string | null> }): ReactElement {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const revoke = (): void => {
    setPending(true);
    void (async (): Promise<void> => {
      setProblem(await onRevoke(grant));
      setPending(false);
      setConfirming(false);
    })();
  };

  return (
    <li className='grid gap-2 p-4'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div>
          <p className='font-medium'>{grant.client_name}</p>
          <p className='text-sm text-muted-foreground'>Allowed {new Date(grant.created_at).toLocaleDateString()}</p>
          <ul className='mt-1 list-disc pl-5 text-sm'>
            {grantScopes(grant).map((scope) => (
              <li key={scope}>{describeScope(scope)}</li>
            ))}
          </ul>
        </div>
        {!confirming && (
          <Button size='sm' variant='outline' aria-label={`Revoke ${grant.client_name}`} onClick={() => setConfirming(true)}>
            Revoke
          </Button>
        )}
      </div>
      {confirming && (
        <div role='alertdialog' aria-label={`Revoke ${grant.client_name}?`} className='grid gap-2 rounded-md border p-3'>
          <p className='text-sm'>
            {grant.client_name} will lose access to your account. It will have to ask you again to use it.
          </p>
          <div className='flex gap-2'>
            <Button size='sm' variant='destructive' disabled={pending} onClick={revoke}>
              Revoke access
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

/** The apps the signed-in user let use their account (oauth_provider grants), each revocable. */
export function ConnectedApps(): ReactElement {
  const client = useClient();
  const grants = useList(GRANTS_ENDPOINT, 'oauth_grants', GrantSchema);
  const [problem, setProblem] = useState<string | null>(null);
  const { mutate: refreshGrants } = grants;
  const revoke = useGuardedSave(
    useCallback(
      async (seen: Grant): Promise<void> => {
        // Names the grant as read (If-Match): one changed meanwhile is not revoked from a stale view.
        await client.delete(`${GRANTS_ENDPOINT}/${encodeURIComponent(seen.id)}`, seen);
        await refreshGrants();
      },
      [client, refreshGrants],
    ),
    GrantSchema,
  );
  // A revoke refused because the grant changed first shows its conflict above the list.
  const settleRevoke = async (revoking: Promise<boolean>): Promise<string | null> =>
    writeProblem(revoking, 'Access could not be revoked.');
  const onRevoke = async (grant: Grant): Promise<string | null> => settleRevoke(revoke.save(grant, {}));
  const listed = grants.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected apps</CardTitle>
        <CardDescription>Apps you let use your account. Revoke one and its access stops at once.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        <ProblemText>{problem}</ProblemText>
        <GuardedConflict
          action={revoke}
          applyLabel='Revoke anyway'
          onResolve={(writing) => {
            void settleRevoke(writing).then(setProblem);
          }}
        />
        {grants.error !== undefined && (
          <LoadProblem what='your connected apps' error={grants.error} onRetry={grants.mutate} />
        )}
        {grants.error === undefined && listed.length === 0 && (
          <ListStatus loading={grants.isLoading}>No apps can use your account.</ListStatus>
        )}
        {listed.length > 0 && (
          <ul aria-label='Connected apps' className='divide-y rounded-md border'>
            {listed.map((grant) => (
              <GrantRow key={grant.id} grant={grant} onRevoke={onRevoke} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
