// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from './entryShape';

const Nothing = (): null => null;

describe('entryShape', () => {
  it('reads a bare entry as its name and nothing placed', () => {
    expect(entryShape({ name: 'email', serverExtension: 'email', displayName: 'Email' })).toEqual({
      name: 'email',
      serverExtension: 'email',
      displayName: 'Email',
      pages: [],
      nav: [],
      tabs: [],
    });
  });

  it('lists its pages, nav entries and tabs, a tab with its role', () => {
    expect(
      entryShape({
        name: 'rota',
        pages: [{ path: 'rota', component: Nothing }],
        navItems: [{ title: 'Rota', url: '/rota' }],
        managementTabs: [
          { id: 'shifts', label: 'Shifts', component: Nothing },
          { id: 'admin', label: 'Admin', component: Nothing, requireRole: 'admin' },
        ],
      }),
    ).toMatchObject({ pages: ['rota'], nav: ['Rota -> /rota'], tabs: ['shifts', 'admin (admin)'] });
  });
});
