// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { AuthServerProvider, StepUpProvider, type StepUpMethods } from '@zephyrex/auth';
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { SWRConfig } from 'swr';
import { configureApiClient } from '../api/client';
import { SidebarProvider } from '../../components/ui/sidebar';
import { Toaster } from '../../components/ui/toaster';
import { TooltipProvider } from '../../components/ui/tooltip';
import { LoadProblem } from '../../components/ui/load-problem';
import { AppDrawerProvider } from '../../components/appwrapper/src/AppDrawer';
import { SidebarContentProvider } from '../../components/appwrapper/src/SidebarContentManager';
import { useDensity } from '../../components/theme/useDensity';
import { RateLimitBanner } from './components/RateLimitBanner';
import { useExtensionsProblem } from './ExtensionRegistry';
import { sessionCache, sessionIdentity } from './sessionCache';
import { subscribeToSession } from './sessionSignal';
import { ManagementTabProvider } from './ManagementTabRegistry';
import { forgetDeletion } from './pages/user/account/deletionNotice';
import type { ZephyrexClientExtension, ZephyrexConfig } from './types';
import { useRateLimit } from './useRateLimit';
import { ZephyrexProvider } from './ZephyrexProvider';

/**
 * The server's list of the extensions it runs could not be read, so the app can't tell which of its
 * features this server supports, and some may not work. The shell says so once, with a way to read
 * the list again. Fixed at the foot of the window, like the rate-limit banner at its head, so it never
 * shifts the layout.
 */
function ExtensionsProblemBanner(): ReactNode {
  const problem = useExtensionsProblem();
  if (problem === null) {
    return null;
  }
  return (
    <div className='pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-3'>
      <LoadProblem
        what='the list of features this server runs'
        error={problem.error}
        onRetry={problem.retry}
        className='pointer-events-auto w-full max-w-xl bg-background shadow-lg'
      />
    </div>
  );
}

// One element: the rate-limit countdown re-renders its boundary every 500 ms, and an element made
// once is skipped by those renders.
const EXTENSIONS_PROBLEM = <ExtensionsProblemBanner />;

/** Any data hook that hits a rate limit puts up the banner until the server's Retry-After passes. */
function RateLimitBoundary({ children }: { children: ReactNode }): ReactNode {
  const { isLimited, remainingMs, reportError: report } = useRateLimit();
  // SWRConfig hands every useSWR below a new config whenever `value` is a new object, so it is kept
  // stable: built inline, each 500 ms countdown tick re-rendered every data hook in the app.
  const swrConfig = useMemo(() => ({ onError: report }), [report]);
  return (
    <SWRConfig value={swrConfig}>
      {isLimited && <RateLimitBanner remainingMs={remainingMs} />}
      {EXTENSIONS_PROBLEM}
      {children}
    </SWRConfig>
  );
}

const unknownOnServer = (): null => null;
/**
 * One object, so SWRConfig hands its readers no new config: only a remount makes a new cache.
 * SWR never retries a failed read by itself: the retry is the one the user sees, LoadProblem's
 * countdown (10 s, or the server's Retry-After when longer), which leaves a lasting 4xx alone. SWR's
 * own retry ran beside it, and each countdown try started another chain of its: 41 requests in two
 * minutes for one failing read, where the countdown alone makes 13 (retryRequests.test.tsx). A read
 * no LoadProblem shows is read again on focus and on reconnect, which stay on.
 */
const PER_SESSION = { provider: sessionCache, shouldRetryOnError: false };

/**
 * One request cache per session. Signing out is a client-side navigation, not a page load, so a
 * cache would outlive it: when a session ends or another replaces it, the page below starts again
 * on a new cache, and the old one, with anything still in flight for it, is dropped. Signing in from
 * signed out keeps the page; the signed-out cache belongs to the new session from then on. The
 * identity is read again on each session notice (`subscribeToSession`: a sign-in or sign-out, a
 * 401, the cookie changing, the tab coming back), and `sessionCache` refuses another session's
 * reads until then.
 */
function SessionScope({ children }: { children: ReactNode }): ReactNode {
  // Null while hydrating: the server can't read the cookie, so that render knows nobody.
  const identity = useSyncExternalStore(subscribeToSession, sessionIdentity, unknownOnServer);
  const [seen, setSeen] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  if (identity !== null && identity !== seen) {
    if (seen !== null && seen !== '') {
      setGeneration((count) => count + 1);
    }
    setSeen(identity);
  }
  // A deleted account's outcome stays up through the remount its ended session causes, and goes
  // once someone signs in: the page then belongs to an account that exists.
  useEffect(() => {
    if (identity !== null && identity !== '') {
      forgetDeletion();
    }
  }, [identity]);
  return (
    <SWRConfig key={generation} value={PER_SESSION}>
      {children}
    </SWRConfig>
  );
}

/** A config without extensions: one array, so the management tabs aren't recomputed each render. */
const NO_EXTENSIONS: ZephyrexClientExtension[] = [];
const NO_PROVIDERS: readonly string[] = [];

/**
 * The ways in a guarded action may ask the user to sign in again by, until the server names the
 * account's own: the ways the app signs people in (as its sign-in pages read them).
 */
function useStepUpMethods({ auth }: ZephyrexConfig, extensions: readonly ZephyrexClientExtension[]): StepUpMethods {
  const password = auth?.authModes?.basic ?? true;
  const passkey = extensions.some((extension) => extension.authModes?.passkey === true);
  const oauthProviders = auth?.oauthProviders ?? NO_PROVIDERS;
  return useMemo(() => ({ password, passkey, oauthProviders }), [password, passkey, oauthProviders]);
}

export function ZephyrexApp({ config, children }: { config: ZephyrexConfig; children: ReactNode }) {
  const extensions = config.extensions ?? NO_EXTENSIONS;
  const stepUpMethods = useStepUpMethods(config, extensions);
  // Configured during render, before any child's first request, so every call uses the app's API base.
  useMemo(() => configureApiClient({ baseUrl: config.server.baseUrl }), [config.server.baseUrl]);
  // The person's density onto <html>, for an app whose layout doesn't already set it from the cookie.
  useDensity();

  return (
    // Outermost, so every read below shares the session's cache: the providers read too (the
    // management tabs ask for the extensions), and a session switch resets what they hold as well.
    <SessionScope>
      <AuthServerProvider baseUrl={config.server.baseUrl}>
        {/* An action guarded with useStepUp that the server refuses for want of a recent sign-in asks
            the same account to sign in again here, and is sent once more; the session stands. */}
        <StepUpProvider methods={stepUpMethods}>
          <ZephyrexProvider config={config}>
            <ManagementTabProvider extensions={extensions}>
              <TooltipProvider>
                <SidebarContentProvider>
                  <SidebarProvider>
                    <AppDrawerProvider>
                      <RateLimitBoundary>{children}</RateLimitBoundary>
                    </AppDrawerProvider>
                    <Toaster />
                  </SidebarProvider>
                </SidebarContentProvider>
              </TooltipProvider>
            </ManagementTabProvider>
          </ZephyrexProvider>
        </StepUpProvider>
      </AuthServerProvider>
    </SessionScope>
  );
}
