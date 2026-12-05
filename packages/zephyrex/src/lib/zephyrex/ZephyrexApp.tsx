// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { AuthServerProvider } from '@zephyrex/auth';
import { type ReactNode, useMemo } from 'react';
import { SWRConfig } from 'swr';
import { configureApiClient } from '../api/client';
import { SidebarProvider } from '../../components/ui/sidebar';
import { Toaster } from '../../components/ui/toaster';
import { TooltipProvider } from '../../components/ui/tooltip';
import { AppDrawerProvider } from '../../components/appwrapper/src/AppDrawer';
import { SidebarContentProvider } from '../../components/appwrapper/src/SidebarContentManager';
import { useDensity } from '../../components/theme/useDensity';
import { RateLimitBanner } from './components/RateLimitBanner';
import { ManagementTabProvider } from './ManagementTabRegistry';
import type { ZephyrexClientExtension, ZephyrexConfig } from './types';
import { useRateLimit } from './useRateLimit';
import { ZephyrexProvider } from './ZephyrexProvider';

/** Any data hook that hits a rate limit puts up the banner until the server's Retry-After passes. */
function RateLimitBoundary({ children }: { children: ReactNode }): ReactNode {
  const { isLimited, remainingMs, reportError: report } = useRateLimit();
  // SWRConfig hands every useSWR below a new config whenever `value` is a new object, so it is kept
  // stable: built inline, each 500 ms countdown tick re-rendered every data hook in the app.
  const swrConfig = useMemo(() => ({ onError: report }), [report]);
  return (
    <SWRConfig value={swrConfig}>
      {isLimited && <RateLimitBanner remainingMs={remainingMs} />}
      {children}
    </SWRConfig>
  );
}

/** A config without extensions: one array, so the management tabs aren't recomputed each render. */
const NO_EXTENSIONS: ZephyrexClientExtension[] = [];

export function ZephyrexApp({ config, children }: { config: ZephyrexConfig; children: ReactNode }) {
  const extensions = config.extensions ?? NO_EXTENSIONS;
  // Configured during render, before any child's first request, so every call uses the app's API base.
  useMemo(() => configureApiClient({ baseUrl: config.server.baseUrl }), [config.server.baseUrl]);
  // The person's density onto <html>, for an app whose layout doesn't already set it from the cookie.
  useDensity();

  return (
    <AuthServerProvider baseUrl={config.server.baseUrl}>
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
    </AuthServerProvider>
  );
}
