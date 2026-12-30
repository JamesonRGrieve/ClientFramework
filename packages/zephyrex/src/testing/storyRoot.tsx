'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ComponentType, type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { SWRConfig } from 'swr';
import { SidebarContentProvider, useSidebarContent } from '../components/appwrapper/src/SidebarContentManager';
import { SidebarProvider } from '../components/ui/sidebar';
import { ZephyrexProvider } from '../lib/zephyrex/ZephyrexProvider';
import type { ZephyrexConfig } from '../lib/zephyrex/types';
import { withSession } from './session';

export const STORY_CONFIG: ZephyrexConfig = { server: { baseUrl: 'http://localhost:1996' }, app: { name: 'Storybook' } };

/**
 * Zephyrex under the story config, with an empty request cache of its own, so each story's msw
 * handlers answer its requests rather than another story's cached ones.
 */
export function ZephyrexStoryRoot({ children }: { children: ReactNode }): ReactElement {
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <ZephyrexProvider config={STORY_CONFIG}>{children}</ZephyrexProvider>
    </SWRConfig>
  );
}

/** A Storybook decorator rendering the story under {@link ZephyrexStoryRoot}. */
export const withZephyrexApi = (Story: ComponentType): ReactElement => (
  <ZephyrexStoryRoot>
    <Story />
  </ZephyrexStoryRoot>
);

/** What a page put in the context sidebar, shown beside it as the shell shows it. */
function StoryContextSidebar(): ReactElement {
  const { title, content } = useSidebarContent();
  return (
    <aside aria-label={title ?? undefined} className='w-72 shrink-0 border-l p-3'>
      {content}
    </aside>
  );
}

/**
 * A Storybook decorator for a page that fills the context sidebar (an agent's, a chain's): the
 * sidebar's providers, and what the page puts there beside it. Put it inside withZephyrexApi.
 */
export const withContextSidebar = (Story: ComponentType): ReactElement => (
  <SidebarContentProvider>
    <SidebarProvider>
      <div className='flex w-full'>
        <div className='min-w-0 flex-1'>
          <Story />
        </div>
        <StoryContextSidebar />
      </div>
    </SidebarProvider>
  </SidebarContentProvider>
);

/**
 * A Storybook decorator for a signed-in story: the browser gets the session's CSRF cookie, without
 * which the session-only reads (the user, their teams) ask nothing. Put it outside withZephyrexApi.
 */
export const withSignedIn = (Story: ComponentType): ReactElement => {
  withSession();
  return <Story />;
};

/**
 * A Storybook decorator for a signed-out story: the session's CSRF cookie cleared, as signing out
 * leaves the browser, so a cookie an earlier story set doesn't sign this one in.
 */
export const withSignedOut = (Story: ComponentType): ReactElement => {
  withSession()();
  return <Story />;
};

/**
 * An async server page (TeamPage, UserPage) rendered in a story: `page` is called once, and what it
 * resolves to shows when it settles, "Loading…" until then.
 */
export function ServerPage({ page }: { page: () => Promise<ReactNode> }): ReactNode {
  // The first page given: a story passes a new arrow each render, and the page is asked for once.
  const [load] = useState(() => page);
  const [rendered, setRendered] = useState<{ node: ReactNode } | null>(null);
  useEffect(() => {
    let live = true;
    const settle = async (): Promise<void> => {
      const node = await load();
      if (live) {
        setRendered({ node });
      }
    };
    void settle();
    return () => {
      live = false;
    };
  }, [load]);
  return rendered === null ? <p className='p-4 text-sm text-muted-foreground'>Loading…</p> : rendered.node;
}
