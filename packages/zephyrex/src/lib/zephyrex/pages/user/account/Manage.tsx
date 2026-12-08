'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from '@jgrieve/forms/components/ui/button';
import { usePasswordPolicy } from '@zephyrex/auth/hooks/usePasswordPolicy';
import Link from 'next/link.js';
import { useRouter } from 'next/navigation.js';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { buttonVariants } from '../../../../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../../../components/ui/card';
import { LoadProblem } from '../../../../../components/ui/load-problem';
import { ProblemText } from '../../../../../components/ui/problem-text';
import { useTeams } from '../../../hooks';
import { DEFAULT_AUTH_PATH } from '../../../authPath';
import { useZephyrexConfig } from '../../../ZephyrexProvider';
import { Account } from './Account';
import { AccountDeleted } from './AccountDeleted';
import { DeleteAccount } from './DeleteAccount';
import { Profile } from './Profile';
import { type Retained, useProfile } from './useProfile';

export type ManageProps = {
  /** The page's heading; none when omitted. */
  heading?: string;
  /** Where "Go to <app>" leads. */
  returnPath?: string;
  /** Extra account sections an app or its extensions add below the built-in ones (e.g. two-factor authentication). */
  sections?: ReactNode;
};

/** The Teams card's id: other pages link to it (`#your-teams`), as an invitation to a team you're already in does. */
const YOUR_TEAMS_ID = 'your-teams';

/**
 * The teams the user belongs to; nothing for someone in none (most apps have no teams to join), and
 * nothing until they have loaded. A read that failed says so, rather than passing for none.
 */
function Teams(): ReactNode {
  const { data: teams = [], error, mutate } = useTeams();
  const card = useRef<HTMLDivElement>(null);
  const shown = error === undefined && teams.length > 0;
  // A link to #your-teams lands before the teams have loaded, so the browser's own jump finds nothing:
  // once the card is there, focus it, which also scrolls it into view.
  useEffect(() => {
    if (shown && window.location.hash === `#${YOUR_TEAMS_ID}`) {
      card.current?.focus();
    }
  }, [shown]);
  if (error !== undefined) {
    return <LoadProblem what='your teams' error={error} onRetry={mutate} />;
  }
  if (!shown) {
    return null;
  }
  return (
    <Card
      ref={card}
      id={YOUR_TEAMS_ID}
      tabIndex={-1}
      className='scroll-mt-16 outline-none focus-visible:ring-2 focus-visible:ring-ring'
    >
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

/** A copy of everything the server holds about the user, offered beside deleting the account. */
function DownloadData({ url }: { url: string }): ReactNode {
  return (
    <Card>
      <CardHeader>
        <CardTitle level={2}>Your data</CardTitle>
        <CardDescription>
          A copy of everything this app keeps about you. You can download it up to five times an hour.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <a href={url} download className={buttonVariants({ variant: 'outline' })}>
          Download my data
        </a>
      </CardContent>
    </Card>
  );
}

/**
 * The signed-in user's account page: profile, password, the extensions' sections, teams, a copy of
 * their data and deleting the account, then what the server kept.
 */
export function Manage({ heading, returnPath = '/', sections }: ManageProps): ReactNode {
  const router = useRouter();
  const { config } = useZephyrexConfig();
  // Email sign-in is by password unless the app turns it off.
  const passwords = config.auth?.authModes?.basic ?? true;
  const { profile, error, isLoading, update, conflict, resolve, discard, changePassword, deleteAccount, exportUrl } =
    useProfile();
  const authPath = config.auth?.authPath ?? DEFAULT_AUTH_PATH;
  // What the server kept once the account was deleted; the page shows only that from then on.
  const [retained, setRetained] = useState<Retained | null>(null);
  // The policy is for the password form, which goes with the account: nothing is fetched after.
  const { data: passwordPolicy } = usePasswordPolicy(config.server.baseUrl, passwords && retained === null);

  return (
    <main className='mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-10'>
      {/* On a phone the way back sits above the page's title; from 640px up they share a row. */}
      <div className='flex flex-col-reverse items-start gap-3 sm:flex-row sm:items-center sm:justify-between'>
        {heading !== undefined && heading !== '' && <h1 className='text-3xl font-semibold text-balance'>{heading}</h1>}
        {retained === null && (
          <Button
            variant='outline'
            onClick={() => {
              router.push(returnPath);
            }}
          >
            Back to {config.app.name}
          </Button>
        )}
      </div>
      {retained !== null ? (
        <AccountDeleted
          retained={retained}
          onSignOut={() => {
            // The session belongs to an account that is gone: sign out, which ends at the start.
            router.push(`${authPath}/logout`);
          }}
        />
      ) : isLoading ? (
        <p className='text-sm text-muted-foreground'>Loading your account…</p>
      ) : error !== undefined || profile === undefined ? (
        <ProblemText>{`Your account could not be loaded${error === undefined ? '.' : `: ${error.message}`}`}</ProblemText>
      ) : (
        <>
          <Profile profile={profile} onSave={update} conflict={conflict} onResolve={resolve} onDiscard={discard} />
          {passwords && <Account onChangePassword={changePassword} passwordPolicy={passwordPolicy} />}
          {sections}
          <Teams />
          <DownloadData url={exportUrl} />
          <DeleteAccount
            note={config.auth?.deletionNote}
            onDelete={async () => {
              setRetained(await deleteAccount());
            }}
          />
        </>
      )}
    </main>
  );
}
