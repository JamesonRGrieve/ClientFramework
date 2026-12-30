// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, render } from '@testing-library/react';
import { CSRF_COOKIE, hasSession } from '@zephyrex/auth';
import { deleteCookie } from 'cookies-next/client';
import type { ReactElement, ReactNode } from 'react';
import { useSWRConfig } from 'swr';
import { describe, expect, it, vi } from 'vitest';
import { ServerPage, STORY_CONFIG, withContextSidebar, withSignedIn, withSignedOut, ZephyrexStoryRoot } from './storyRoot';
import { SidebarContent } from '@/components/appwrapper/src/SidebarContentManager';
import { useZephyrexConfig } from '@/lib/zephyrex/ZephyrexProvider';

function ConfigProbe(): ReactElement {
  const { config } = useZephyrexConfig();
  const { cache } = useSWRConfig();
  return <p>{`${config.app.name} ${config.server.baseUrl} ${[...cache.keys()].length}`}</p>;
}

describe('ZephyrexStoryRoot', () => {
  it('renders its story under the story config, with an empty request cache', () => {
    const { container } = render(
      <ZephyrexStoryRoot>
        <ConfigProbe />
      </ZephyrexStoryRoot>,
    );
    expect(container.textContent).toBe(`${STORY_CONFIG.app.name} ${STORY_CONFIG.server.baseUrl} 0`);
  });

  it('gives each story a cache of its own', () => {
    const seenCaches = new Set<ReturnType<typeof useSWRConfig>['cache']>();
    function CacheProbe(): ReactElement {
      seenCaches.add(useSWRConfig().cache);
      return <p />;
    }
    render(
      <ZephyrexStoryRoot>
        <CacheProbe />
      </ZephyrexStoryRoot>,
    );
    render(
      <ZephyrexStoryRoot>
        <CacheProbe />
      </ZephyrexStoryRoot>,
    );
    expect(seenCaches.size).toBe(2);
  });
});

describe('withSignedIn', () => {
  it('renders the story in a browser with a session', () => {
    const { container } = render(withSignedIn(() => <p>story</p>));
    expect(container.textContent).toBe('story');
    expect(hasSession()).toBe(true);
    deleteCookie(CSRF_COOKIE);
  });
});

describe('withSignedOut', () => {
  it('renders the story in a browser with no session, though an earlier story left one', () => {
    render(withSignedIn(() => <p>earlier</p>));
    const { container } = render(withSignedOut(() => <p>story</p>));
    expect(container.textContent).toBe('story');
    expect(hasSession()).toBe(false);
  });
});

describe('ServerPage', () => {
  it('shows Loading until the async page settles, then what it rendered, asking for it once', async () => {
    const deferred: { settle?: (node: ReactNode) => void } = {};
    const page = vi.fn(
      async (): Promise<ReactNode> =>
        new Promise((resolve) => {
          deferred.settle = resolve;
        }),
    );
    const view = render(<ServerPage page={page} />);
    expect(view.getByText('Loading…')).toBeInTheDocument();
    await act(async () => {
      deferred.settle?.(<h1>Team management</h1>);
      return Promise.resolve();
    });
    expect(await view.findByRole('heading', { name: 'Team management' })).toBeInTheDocument();
    expect(page).toHaveBeenCalledTimes(1);
  });
});

describe('withContextSidebar', () => {
  it('shows what the story puts in the context sidebar beside it', async () => {
    function Page(): ReactElement {
      return (
        <>
          <p>The page</p>
          <SidebarContent title='Agent management'>
            <p>The switcher</p>
          </SidebarContent>
        </>
      );
    }
    const view = render(withContextSidebar(Page));
    expect(view.getByText('The page')).toBeInTheDocument();
    expect(await view.findByRole('complementary', { name: 'Agent management' })).toHaveTextContent('The switcher');
  });
});
