// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mediaExtension as registered } from 'zephyrex/extensions';
import { mediaExtension, WatchListRoute } from './extension';
import { renderMedia } from './testing.mocks';

// The page's path, pinned as a literal so a renamed route fails here.
const PAGE = '/watch-list';

describe('mediaExtension', () => {
  it('is the registered media extension, with the watch-list and a menu entry', () => {
    expect(mediaExtension).toMatchObject({ name: 'media', serverExtension: 'media' });
    expect(mediaExtension.displayName).toBe(registered.displayName);
    expect(mediaExtension.pages).toEqual([{ path: PAGE, component: WatchListRoute }]);
    expect(mediaExtension.navItems).toEqual([{ title: 'Watch-list', url: PAGE }]);
  });

  it('mounts the watch-list', async () => {
    const view = renderMedia(createElement(WatchListRoute));
    expect(await view.findByRole('heading', { name: 'Watch-list', level: 1 })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('keeps its pages behind sign-in', () => {
    expect(mediaExtension.privateRoutes).toEqual([PAGE]);
  });
});
