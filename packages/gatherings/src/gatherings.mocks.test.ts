// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { emptyGatheringsStore, gatheringsFixture, guestOf, ME, PEOPLE, seenBy } from './gatherings.mocks';

describe('the gatherings mock', () => {
  it('seats the picnic in the order guests said yes, Cy first in line', () => {
    const picnic = rowOf(gatheringsFixture().gatherings, 'g-picnic');
    expect(picnic.guests.map(({ user_id: id, has_place: place, waitlist_position: turn }) => [id, place, turn])).toEqual([
      ['u-ada', true, null],
      ['u-bo', true, null],
      ['u-cy', false, 1],
    ]);
    expect(picnic.counts).toEqual({ invited: 3, going: 2, waiting: 1, maybe: 0, no: 0, unanswered: 0 });
  });

  it('shows a guest only their own entry and proposals unless the host lets guests see each other', () => {
    const picnic = rowOf(gatheringsFixture().gatherings, 'g-picnic');
    const bo = seenBy(picnic, 'u-bo');
    expect(bo.you?.note).toBe('Bringing lemonade');
    expect(bo.guests).toEqual([]);
    expect(bo.proposals.map(({ id }) => id)).toEqual(['p-1']);
    expect(seenBy(picnic, 'u-ada').proposals).toEqual([]);
    const open = seenBy({ ...picnic, guests_see_each_other: true }, 'u-ada');
    expect(open.guests.map(({ note }) => note)).toEqual([null, null, null]);
    expect(seenBy(picnic, ME).you).toBeNull();
  });

  it('finds one guest’s entry, and refuses someone not on the list', () => {
    const dinner = rowOf(gatheringsFixture().gatherings, 'g-dinner');
    expect(guestOf(dinner, ME).answer).toBe('invited');
    expect(() => guestOf(dinner, 'u-cy')).toThrow("u-cy is not on g-dinner's list.");
  });

  it('starts empty when asked, and knows three people to invite', () => {
    expect(emptyGatheringsStore().gatherings).toEqual([]);
    expect(PEOPLE.map(({ name }) => name)).toEqual(['Ada', 'Bo', 'Cy']);
  });
});
