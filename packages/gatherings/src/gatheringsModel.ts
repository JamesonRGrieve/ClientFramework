// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server's gatherings extension answers: a gathering as the person asking sees it, with
// its guests' answers, places and waitlist, and the other times guests proposed.
import { z } from 'zod';

/** What a guest may answer; until they do, they are `invited`. */
export const ANSWERS = ['yes', 'maybe', 'no'] as const;
export type Answer = (typeof ANSWERS)[number];
type GuestAnswer = Answer | 'invited';

const GuestEntrySchema = z.object({
  user_id: z.string(),
  answer: z.enum(['invited', ...ANSWERS]),
  note: z.string().nullish(),
  has_place: z.boolean(),
  waitlist_position: z.number().int().nullish(),
  answered_at: z.string().nullish(),
});
export type GuestEntry = z.infer<typeof GuestEntrySchema>;

const ProposalSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  note: z.string().nullish(),
  status: z.enum(['pending', 'accepted', 'declined']),
  created_at: z.string().nullish(),
});
export type Proposal = z.infer<typeof ProposalSchema>;

const CountsSchema = z.object({
  invited: z.number().int(),
  going: z.number().int(),
  waiting: z.number().int(),
  maybe: z.number().int(),
  no: z.number().int(),
  unanswered: z.number().int(),
});

export const GatheringSchema = z.object({
  id: z.string(),
  title: z.string(),
  place: z.string().nullish(),
  details: z.string().nullish(),
  starts_at: z.string(),
  ends_at: z.string(),
  capacity: z.number().int().nullish(),
  guests_see_each_other: z.boolean(),
  cancelled_at: z.string().nullish(),
  host_id: z.string(),
  counts: CountsSchema,
  /** The asker's own entry; null for the host. */
  you: GuestEntrySchema.nullish(),
  guests: z.array(GuestEntrySchema),
  proposals: z.array(ProposalSchema),
  in_your_calendar: z.boolean(),
  calendars_failed: z.number().int(),
  created_at: z.string().nullish(),
  /** Its version: every action names it in If-Match. */
  updated_at: z.string().nullish(),
});
export type Gathering = z.infer<typeof GatheringSchema>;

export const GatheringListSchema = z.object({ gatherings: z.array(GatheringSchema) });
export const BookedSchema = z.object({
  booked: z.array(z.string()),
  not_booked: z.array(z.string()),
  failed: z.array(z.string()),
});
export type Booked = z.infer<typeof BookedSchema>;

/** Someone the app lets the host invite: their account id and the name to show. */
export interface GatheringPerson {
  id: string;
  name: string;
}

/** The server's limits, so a form stops before the server refuses. */
export const LIMITS = { title: 200, place: 200, details: 5000, note: 1000, guests: 100, pendingProposals: 5 } as const;

export function answerLabel(answer: GuestAnswer): string {
  switch (answer) {
    case 'yes':
      return 'Going';
    case 'maybe':
      return 'Maybe';
    case 'no':
      return "Can't go";
    case 'invited':
      return 'Not answered';
  }
}

/** What a guest's own answer means for them: going, in line (and where), or what they said. */
export function standing(entry: Pick<GuestEntry, 'answer' | 'has_place' | 'waitlist_position'>): string {
  if (entry.waitlist_position !== null && entry.waitlist_position !== undefined) {
    return `On the waitlist, number ${String(entry.waitlist_position)}`;
  }
  if (entry.answer === 'yes' && entry.has_place) {
    return 'Going, with a place';
  }
  if (entry.answer === 'invited' && entry.has_place) {
    return 'The time changed: your place is kept until you answer again';
  }
  return answerLabel(entry.answer);
}

/** Whether the gathering is over or called off, so no one may answer, propose, invite or book. */
export const isClosed = (gathering: Pick<Gathering, 'cancelled_at' | 'ends_at'>, now: Date = new Date()): boolean =>
  (gathering.cancelled_at ?? null) !== null || new Date(gathering.ends_at).getTime() <= now.getTime();

/** An iCalendar time: UTC, no separators. */
const icsTime = (moment: string): string => `${new Date(moment).toISOString().replace(/[-:]/g, '').split('.')[0] ?? ''}Z`;

/** Text as iCalendar holds it: backslashes, semicolons, commas and newlines escaped. */
const icsText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/**
 * A one-event calendar file of the gathering, for someone with no connected calendar. Unlike a
 * booking, the copy it makes does not follow later changes.
 */
export function gatheringIcs(gathering: Gathering, stamp: Date = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Zephyrex//Gatherings//EN',
    'BEGIN:VEVENT',
    `UID:${gathering.id}@zephyrex-gatherings`,
    `DTSTAMP:${icsTime(stamp.toISOString())}`,
    `DTSTART:${icsTime(gathering.starts_at)}`,
    `DTEND:${icsTime(gathering.ends_at)}`,
    `SUMMARY:${icsText(gathering.title)}`,
    ...((gathering.place ?? '') === '' ? [] : [`LOCATION:${icsText(gathering.place ?? '')}`]),
    ...((gathering.details ?? '') === '' ? [] : [`DESCRIPTION:${icsText(gathering.details ?? '')}`]),
    ...((gathering.cancelled_at ?? null) === null ? [] : ['STATUS:CANCELLED']),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** A moment as a datetime-local input holds it: the reader's own wall clock, to the minute. */
export function toLocalInput(moment: string): string {
  const at = new Date(moment);
  return `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** A datetime-local value as the server needs it: a moment with its zone (UTC). */
export const fromLocalInput = (value: string): string => new Date(value).toISOString();

/** When it is, in the reader's own words and zone. */
export function whenLabel({ starts_at: starts, ends_at: ends }: { starts_at: string; ends_at: string }): string {
  const from = new Date(starts);
  const to = new Date(ends);
  const day = (at: Date): string =>
    at.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const time = (at: Date): string => at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return day(from) === day(to)
    ? `${day(from)}, ${time(from)} – ${time(to)}`
    : `${day(from)}, ${time(from)} – ${day(to)}, ${time(to)}`;
}
