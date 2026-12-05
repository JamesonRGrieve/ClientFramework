'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from '@jgrieve/forms/components/ui/button';
import { usePasswordPolicy } from '@zephyrex/auth/hooks/usePasswordPolicy';
import Link from 'next/link.js';
import { useRouter } from 'next/navigation.js';
import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../../../components/ui/card';
import { ProblemText } from '../../../../../components/ui/problem-text';
import { useTeams } from '../../../hooks';
import { DEFAULT_AUTH_PATH } from '../../../authPath';
import { useZephyrexConfig } from '../../../ZephyrexProvider';
import { Account } from './Account';
import { DeleteAccount } from './DeleteAccount';
import { Profile } from './Profile';
import { useProfile } from './useProfile';

export type ManageProps = {
  /** The page's heading; none when omitted. */
  heading?: string;
  /** Where "Go to <app>" leads. */
  returnPath?: string;
  /** Extra account sections an app or its extensions add below the built-in ones (e.g. two-factor authentication). */
  sections?: ReactNode;
};

/** The teams the user belongs to; nothing for someone in none (most apps have no teams to join). */
function Teams(): ReactNode {
  const { data: teams = [] } = useTeams();
  if (teams.length === 0) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Teams</CardTitle>
        <CardDescription>The teams you belong to.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul aria-label='Your teams' className='divide-y rounded-md border'>
          {teams.map((team) => (
            <li key={team.id}>
              <Link href={`/team/${team.id}`} className='block px-4 py-3 text-sm font-medium hover:bg-muted'>
                {team.name}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** The signed-in user's account page: profile, password, the extensions' sections, teams, and deleting the account. */
export function Manage({ heading, returnPath = '/', sections }: ManageProps): ReactNode {
  const router = useRouter();
  const { config } = useZephyrexConfig();
  // Email sign-in is by password unless the app turns it off.
  const passwords = config.auth?.authModes?.basic ?? true;
  const { profile, error, isLoading, update, conflict, resolve, discard, changePassword, deleteAccount } = useProfile();
  const authPath = config.auth?.authPath ?? DEFAULT_AUTH_PATH;
  const { data: passwordPolicy } = usePasswordPolicy(config.server.baseUrl, passwords);

  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      {/* On a phone the way back sits above the page's title; from 640px up they share a row. */}
      <div className='flex flex-col-reverse items-start gap-3 sm:flex-row sm:items-center sm:justify-between'>
        {heading !== undefined && heading !== '' && <h1 className='text-3xl font-semibold text-balance'>{heading}</h1>}
        <Button
          variant='outline'
          onClick={() => {
            router.push(returnPath);
          }}
        >
          Back to {config.app.name}
        </Button>
      </div>
      {isLoading ? (
        <p className='text-sm text-muted-foreground'>Loading your account…</p>
      ) : error !== undefined || profile === undefined ? (
        <ProblemText>{`Your account could not be loaded${error === undefined ? '.' : `: ${error.message}`}`}</ProblemText>
      ) : (
        <>
          <Profile profile={profile} onSave={update} conflict={conflict} onResolve={resolve} onDiscard={discard} />
          {passwords && <Account onChangePassword={changePassword} passwordPolicy={passwordPolicy} />}
          {sections}
          <Teams />
          <DeleteAccount
            note={config.auth?.deletionNote}
            onDelete={async () => {
              await deleteAccount();
              // The session belongs to an account that is gone: sign out, which ends at the start.
              router.push(`${authPath}/logout`);
            }}
          />
        </>
      )}
    </main>
  );
}
