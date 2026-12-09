// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { byPriority, priorityOf } from './priority';

describe('priorityOf', () => {
  it("is the entry's own priority, or 50 when it gives none", () => {
    expect(priorityOf({ priority: 10 })).toBe(10);
    expect(priorityOf({ priority: 0 })).toBe(0);
    expect(priorityOf({})).toBe(50);
    expect(priorityOf({ priority: undefined })).toBe(50);
  });
});

describe('byPriority', () => {
  it('puts the lowest priority first, counting a missing one as 50', () => {
    const entries = [{ id: 'late', priority: 90 }, { id: 'default' }, { id: 'early', priority: 5 }];
    expect(byPriority(entries).map(({ id }) => id)).toEqual(['early', 'default', 'late']);
  });

  it('keeps registration order among equal priorities, a missing one equal to 50', () => {
    const entries = [{ id: 'a', priority: 50 }, { id: 'b' }, { id: 'c', priority: 50 }];
    expect(byPriority(entries).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  it('returns a copy, leaving the list it was given as it was', () => {
    const entries = [
      { id: 'second', priority: 2 },
      { id: 'first', priority: 1 },
    ];
    const sorted = byPriority(entries);
    expect(sorted).not.toBe(entries);
    expect(entries.map(({ id }) => id)).toEqual(['second', 'first']);
  });
});
