// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { calendarExtension as registered } from 'zephyrex/extensions';
import { AvailabilityRoute, calendarExtension } from './extension';
import { renderCalendar } from './testing.mocks';

// The page's path, pinned as a literal so a renamed route fails here.
const PAGE = '/availability';

describe('calendarExtension', () => {
  it('is the registered calendar extension, with shared availability and a menu entry', () => {
    expect(calendarExtension).toMatchObject({ name: 'calendar', serverExtension: 'calendar' });
    expect(calendarExtension.displayName).toBe(registered.displayName);
    expect(calendarExtension.pages).toEqual([{ path: PAGE, component: AvailabilityRoute }]);
    expect(calendarExtension.navItems).toEqual([{ title: 'Shared availability', url: PAGE }]);
  });

  it('mounts the page', async () => {
    const view = renderCalendar(createElement(AvailabilityRoute));
    expect(await view.findByRole('heading', { name: 'Shared availability', level: 1 })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('keeps its pages behind sign-in', () => {
    expect(calendarExtension.privateRoutes).toEqual([PAGE]);
  });
});
