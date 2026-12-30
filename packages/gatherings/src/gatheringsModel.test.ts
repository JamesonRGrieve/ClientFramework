// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture } from './gatherings.mocks';
import {
  answerLabel,
  fromLocalInput,
  type Gathering,
  gatheringIcs,
  isClosed,
  standing,
  toLocalInput,
  whenLabel,
} from './gatheringsModel';

const picnic = (): Gathering => rowOf(gatheringsFixture().gatherings, 'g-picnic');

describe('the gatherings model', () => {
  it('names each answer for the reader', () => {
    expect(answerLabel('yes')).toBe('Going');
    expect(answerLabel('maybe')).toBe('Maybe');
    expect(answerLabel('no')).toBe("Can't go");
    expect(answerLabel('invited')).toBe('Not answered');
  });

  it('says where a guest stands: a place, a turn in line, or a place kept through a new time', () => {
    expect(standing({ answer: 'yes', has_place: true, waitlist_position: null })).toBe('Going, with a place');
    expect(standing({ answer: 'yes', has_place: false, waitlist_position: 2 })).toBe('On the waitlist, number 2');
    expect(standing({ answer: 'invited', has_place: true, waitlist_position: null })).toBe(
      'The time changed: your place is kept until you answer again',
    );
    expect(standing({ answer: 'maybe', has_place: false, waitlist_position: null })).toBe('Maybe');
  });

  it('is closed once called off or over', () => {
    const now = new Date('2027-01-01T00:00:00Z');
    expect(isClosed({ cancelled_at: null, ends_at: '2027-06-01T00:00:00Z' }, now)).toBe(false);
    expect(isClosed({ cancelled_at: '2026-12-01T00:00:00Z', ends_at: '2027-06-01T00:00:00Z' }, now)).toBe(true);
    expect(isClosed({ cancelled_at: null, ends_at: '2026-06-01T00:00:00Z' }, now)).toBe(true);
  });

  it('writes a calendar file with its times in UTC and its text escaped', () => {
    const ics = gatheringIcs(
      { ...picnic(), details: 'Bring a blanket; and food,\nplease' },
      new Date('2026-12-30T00:00:00Z'),
    );
    expect(ics.split('\r\n')).toEqual(
      expect.arrayContaining([
        'BEGIN:VEVENT',
        'UID:g-picnic@zephyrex-gatherings',
        'DTSTAMP:20261230T000000Z',
        'DTSTART:20270612T180000Z',
        'DTEND:20270612T200000Z',
        'SUMMARY:Picnic in the park',
        'LOCATION:Hawrelak Park',
        'DESCRIPTION:Bring a blanket\\; and food\\,\\nplease',
      ]),
    );
    expect(ics).not.toContain('STATUS:CANCELLED');
    expect(gatheringIcs({ ...picnic(), place: null, cancelled_at: '2026-12-01T00:00:00Z' })).toContain('STATUS:CANCELLED');
    expect(gatheringIcs({ ...picnic(), place: null })).not.toContain('LOCATION');
  });

  it('turns a moment into a datetime-local value and back', () => {
    const moment = '2027-06-12T18:00:00.000Z';
    expect(fromLocalInput(toLocalInput(moment))).toBe(moment);
  });

  it('says when it is, once for a single day and with both days for a longer one', () => {
    const sameDay = whenLabel({ starts_at: '2027-06-12T18:00:00Z', ends_at: '2027-06-12T19:00:00Z' });
    const twoDays = whenLabel({ starts_at: '2027-06-12T18:00:00Z', ends_at: '2027-06-15T19:00:00Z' });
    expect(sameDay.split(' – ')).toHaveLength(2);
    expect(twoDays.split(', ').length).toBeGreaterThan(sameDay.split(', ').length);
  });
});
