// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { gatheringsExtension as registered } from 'zephyrex/extensions';
import { GatheringsRoute, gatheringsExtension } from './extension';
import { renderGatherings } from './testing.mocks';

describe('gatheringsExtension', () => {
  it('is the registered gatherings extension, with its page and a menu entry', () => {
    expect(gatheringsExtension).toMatchObject({ name: 'gatherings', serverExtension: 'gatherings' });
    expect(gatheringsExtension.displayName).toBe(registered.displayName);
    expect(gatheringsExtension.pages).toEqual([{ path: '/gatherings', component: GatheringsRoute }]);
    expect(gatheringsExtension.navItems).toEqual([{ title: 'Gatherings', url: '/gatherings' }]);
  });

  it('mounts the gatherings page', async () => {
    const view = renderGatherings(createElement(GatheringsRoute));
    expect(await view.findByRole('heading', { name: 'Gatherings', level: 1 })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('keeps its pages behind sign-in', () => {
    expect(gatheringsExtension.privateRoutes).toEqual(['/gatherings']);
  });
});
