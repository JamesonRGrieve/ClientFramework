// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { CaretRightIcon } from '@radix-ui/react-icons';
import { BadgeCheck, LogIn, LogOut, RotateCw } from 'lucide-react';
import { useState } from 'react';

import { getGravatarUrl } from '@zephyrex/auth/gravatar';
import { useRouter } from 'next/navigation.js';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { Appearances } from '@/components/appwrapper/src/UserMenu';
import { DEFAULT_AUTH_PATH, MANAGE_PAGE } from '@/lib/zephyrex/authPath';
import { cn } from '@/lib/utils';
import { ApiError } from '@/lib/zephyrex/client';
import { type User, useHasSession, useUser } from '@/lib/zephyrex/hooks';
import { useZephyrexConfig } from '@/lib/zephyrex/ZephyrexProvider';
import { securityConfig } from '@/lib/zephyrex/securityConfig';

type SignedInUser = Pick<User, 'email' | 'first_name' | 'last_name'>;

/** The user's Gravatar, unless the app turns Gravatar off (`app.gravatar`), falling back to their initials. */
export function UserAvatar({ user }: { user: SignedInUser | undefined }) {
  const { config } = useZephyrexConfig();
  const firstName = user?.first_name ?? '';
  return (
    <Avatar className='w-8 h-8 rounded-lg'>
      {securityConfig(config).gravatar && (
        <AvatarImage src={getGravatarUrl(user?.email ?? '')} {...(firstName === '' ? {} : { alt: firstName })} />
      )}
      <AvatarFallback className='rounded-lg'>{user === undefined ? null : (userInitials(user) ?? emailInitials(user.email))}</AvatarFallback>
    </Avatar>
  );
}

const UNAUTHORIZED = 401;
/** Whether the error says the session is gone (a 401): then the offer is to sign in, not to try again. */
const sessionGone = (error: Error): boolean => error instanceof ApiError && error.status === UNAUTHORIZED;

/**
 * The account could not be loaded for someone who is signed in: say so, and try again in place. It
 * never offers "Sign in" to a person who already is. Collapsed to an icon, the tooltip says the same.
 */
function AccountProblem({ retry }: { retry: () => Promise<unknown> }) {
  const [retrying, setRetrying] = useState(false);
  const tryAgain = (): void => {
    if (retrying) {
      return;
    }
    setRetrying(true);
    void retry().finally(() => {
      setRetrying(false);
    });
  };
  return (
    <SidebarMenuButton
      side='left'
      size='lg'
      tooltip='Couldn’t load your account. Try again.'
      aria-busy={retrying}
      className='group-data-[collapsible=icon]:my-2 pl-0'
      onClick={tryAgain}
    >
      <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive'>
        <RotateCw aria-hidden className={cn('size-4', retrying && 'motion-safe:animate-spin')} />
      </span>
      <div className='grid flex-1 text-sm leading-tight text-left'>
        <span className='font-semibold truncate'>Couldn’t load your account</span>
        <span className='text-xs truncate text-muted-foreground'>{retrying ? 'Trying again…' : 'Try again'}</span>
      </div>
    </SidebarMenuButton>
  );
}

export function NavUser() {
  const { isMobile } = useSidebar('left');
  const router = useRouter();
  const { config } = useZephyrexConfig();
  const authPath = config.auth?.authPath ?? DEFAULT_AUTH_PATH;
  // The shared hook: it asks only with a session, and is the one source of the user app-wide.
  const { data: user, isLoading, error, mutate } = useUser();
  const signedIn = useHasSession();
  const email = user?.email ?? '';
  const hasUser = email !== '';
  const fullName = [user?.first_name, user?.last_name].filter((part) => part !== null && part !== undefined).join(' ');

  const handleLogout = () => {
    router.push(`${authPath}/logout`);
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {hasUser || isLoading ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                side='left'
                size='lg'
                // While the user loads, the button holds only placeholders: it still needs a name.
                aria-label={hasUser ? undefined : 'Your account'}
                className='data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground group-data-[collapsible=icon]:my-2 pl-0 transition-none'
              >
                <UserAvatar user={user} />
                <div className='grid flex-1 text-sm leading-tight text-left'>
                  {hasUser ? (
                    <>
                      <span className='font-semibold capitalize truncate'>{fullName}</span>
                      <span className='text-xs truncate'>{email}</span>
                    </>
                  ) : (
                    // Loading state: show skeleton while validating
                    <>
                      <Skeleton className='w-1/2 h-3 mb-1' />
                      <Skeleton className='h-3' />
                    </>
                  )}
                </div>

                <CaretRightIcon className='ml-auto size-4' />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className='w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg'
              side={isMobile ? 'bottom' : 'right'}
              align='end'
              sideOffset={4}
            >
              <DropdownMenuLabel className='p-0 font-normal'>
                <div className='flex items-center gap-2 px-1 py-2 text-sm text-left'>
                  <UserAvatar user={user} />
                  <div className='grid flex-1 text-sm leading-tight text-left'>
                    <span className='font-semibold truncate'>{fullName}</span>
                    <span className='text-xs truncate'>{email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => router.push(`${authPath}${MANAGE_PAGE}`)}>
                  <BadgeCheck className='mr-2 size-4' />
                  Account
                </DropdownMenuItem>
              </DropdownMenuGroup>

              <Appearances />
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className='mr-2 size-4' />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : signedIn && error !== undefined && !sessionGone(error) ? (
          <AccountProblem retry={mutate} />
        ) : (
          <SidebarMenuButton
            side='left'
            size='lg'
            className='group-data-[collapsible=icon]:my-2 pl-0'
            onClick={() => router.push(authPath)}
          >
            {/* An icon, not initials: "SI" read as someone's avatar before anyone had signed in. */}
            <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground'>
              <LogIn aria-hidden className='size-4' />
            </span>
            <div className='grid flex-1 text-sm leading-tight text-left'>
              <span className='font-semibold truncate'>Sign in</span>
            </div>
            <CaretRightIcon className='ml-auto size-4' />
          </SidebarMenuButton>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** The user's initials for an avatar fallback, or null without both names. */
export function userInitials(user: Partial<Pick<User, 'first_name' | 'last_name'>>): string | null {
  const first = user.first_name?.trim().charAt(0) ?? '';
  const last = user.last_name?.trim().charAt(0) ?? '';
  return first === '' || last === '' ? null : `${first}${last}`.toUpperCase();
}

/**
 * Initials from an email address, for a person who gave no name: the first letter of each of the
 * first two parts of its local part ("ada.lovelace@…" → "AL", "ada@…" → "A"), or null when there's
 * none, so the avatar is never blank beside the address (Text Mutation's review, 2026-11-21).
 */
export function emailInitials(email: string): string | null {
  const local = email.split('@')[0] ?? '';
  const parts = local.split(/[._+-]+/).filter((part) => /^[a-z]/i.test(part));
  const letters = parts
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('');
  return letters === '' ? null : letters.toUpperCase();
}
