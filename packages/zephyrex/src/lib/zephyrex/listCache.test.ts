// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { type ListHandle, listsOn, watchList } from './listCache';

const ROUTE = 'http://api.test/v1/task';

const handle = (): ListHandle => ({ put: vi.fn(), drop: vi.fn(), refresh: vi.fn() });

describe('listCache', () => {
  it('hands out the lists watching a route until each stops', () => {
    const first = handle();
    const second = handle();
    const stopFirst = watchList(ROUTE, first);
    const stopSecond = watchList(ROUTE, second);
    expect(listsOn(ROUTE)).toEqual([first, second]);
    expect(listsOn('http://api.test/v1/team')).toEqual([]);
    stopFirst();
    expect(listsOn(ROUTE)).toEqual([second]);
    stopSecond();
    expect(listsOn(ROUTE)).toEqual([]);
  });
});
