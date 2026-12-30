// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory gatherings server for the package's tests and stories (never compiled into dist).
// It keeps each gathering as its host sees it and answers everyone else as the server does: their
// own entry, the other guests only where the host lets them, and only their own proposals.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { notFound, refuseStale, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import { GATHERINGS_ENDPOINT } from './gatheringsApi';
import { ANSWERS, type Gathering, type GatheringPerson, type GuestEntry } from './gatheringsModel';

export const ME = 'u-me';
export const PEOPLE: GatheringPerson[] = [
  { id: 'u-ada', name: 'Ada' },
  { id: 'u-bo', name: 'Bo' },
  { id: 'u-cy', name: 'Cy' },
];
const FIXTURE_VERSION = '2026-12-01T09:00:00';
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;

export interface GatheringsStore {
  /** Each gathering as its host sees it. */
  gatherings: Gathering[];
  /** Whose calendars each gathering was booked into. */
  booked: Record<string, string[]>;
}

const guest = (userId: string, answer: GuestEntry['answer'], answeredAt: string | null = null): GuestEntry => ({
  user_id: userId,
  answer,
  note: null,
  has_place: false,
  waitlist_position: null,
  answered_at: answeredAt,
});

/** Places in the order guests said yes, the rest in line; the counts to match. */
function seated(gathering: Gathering): Gathering {
  const yes = gathering.guests
    .filter(({ answer }) => answer === 'yes')
    .sort((a, b) => (a.answered_at ?? '').localeCompare(b.answered_at ?? ''));
  const capacity = gathering.capacity ?? Number.POSITIVE_INFINITY;
  const line = new Map(yes.map(({ user_id: id }, index) => [id, index]));
  const guests = gathering.guests.map((entry) => {
    const turn = line.get(entry.user_id);
    if (turn === undefined) {
      return { ...entry, waitlist_position: null };
    }
    return turn < capacity
      ? { ...entry, has_place: true, waitlist_position: null }
      : { ...entry, has_place: false, waitlist_position: turn - capacity + 1 };
  });
  const said = (answer: GuestEntry['answer']): number => guests.filter((entry) => entry.answer === answer).length;
  return {
    ...gathering,
    guests,
    counts: {
      invited: guests.length,
      going: guests.filter(({ answer, has_place: hasPlace }) => answer === 'yes' && hasPlace).length,
      waiting: guests.filter(({ waitlist_position: turn }) => turn !== null).length,
      maybe: said('maybe'),
      no: said('no'),
      unanswered: said('invited'),
    },
  };
}

const stored = (fields: Partial<Gathering> & Pick<Gathering, 'id' | 'title' | 'starts_at' | 'ends_at'>): Gathering =>
  seated({
    place: null,
    details: null,
    capacity: null,
    guests_see_each_other: false,
    cancelled_at: null,
    host_id: ME,
    counts: { invited: 0, going: 0, waiting: 0, maybe: 0, no: 0, unanswered: 0 },
    you: null,
    guests: [],
    proposals: [],
    in_your_calendar: false,
    calendars_failed: 0,
    created_at: FIXTURE_VERSION,
    updated_at: FIXTURE_VERSION,
    ...fields,
  });

/**
 * A picnic the user hosts, full, with Cy in line and Bo proposing another day; a dinner Ada hosts
 * that the user is invited to; and a past party.
 */
export function gatheringsFixture(): GatheringsStore {
  return {
    gatherings: [
      stored({
        id: 'g-picnic',
        title: 'Picnic in the park',
        place: 'Hawrelak Park',
        details: 'Bring a blanket.',
        starts_at: '2027-06-12T18:00:00Z',
        ends_at: '2027-06-12T20:00:00Z',
        capacity: 2,
        guests: [
          guest('u-ada', 'yes', '2026-12-02T10:00:00Z'),
          { ...guest('u-bo', 'yes', '2026-12-02T11:00:00Z'), note: 'Bringing lemonade' },
          guest('u-cy', 'yes', '2026-12-02T12:00:00Z'),
        ],
        proposals: [
          {
            id: 'p-1',
            user_id: 'u-bo',
            starts_at: '2027-06-13T18:00:00Z',
            ends_at: '2027-06-13T20:00:00Z',
            note: 'Sunday suits more of us',
            status: 'pending',
            created_at: FIXTURE_VERSION,
          },
        ],
      }),
      stored({
        id: 'g-dinner',
        title: 'Dinner at Ada’s',
        place: '12 Elm Street',
        starts_at: '2027-07-01T01:00:00Z',
        ends_at: '2027-07-01T03:00:00Z',
        host_id: 'u-ada',
        guests: [guest(ME, 'invited'), guest('u-bo', 'yes', '2026-12-03T10:00:00Z')],
      }),
      stored({
        id: 'g-party',
        title: 'New Year party',
        starts_at: '2026-01-01T03:00:00Z',
        ends_at: '2026-01-01T07:00:00Z',
        guests: [guest('u-ada', 'yes', '2025-12-20T10:00:00Z')],
      }),
    ],
    booked: {},
  };
}

export function emptyGatheringsStore(): GatheringsStore {
  return { gatherings: [], booked: {} };
}

/** The gathering as `viewer` sees it, as the server answers it. */
export function seenBy(held: Gathering, viewer: string, booked: readonly string[] = []): Gathering {
  const inYourCalendar = booked.includes(viewer);
  if (held.host_id === viewer) {
    return { ...held, you: null, in_your_calendar: inYourCalendar };
  }
  const you = held.guests.find(({ user_id: id }) => id === viewer) ?? null;
  return {
    ...held,
    you,
    guests: held.guests_see_each_other
      ? held.guests.map((entry) => (entry.user_id === viewer ? entry : { ...entry, note: null }))
      : [],
    proposals: held.proposals.filter(({ user_id: id }) => id === viewer),
    in_your_calendar: inYourCalendar,
  };
}

/** `userId`'s entry on the gathering, for stories and tests that show one guest's side. */
export function guestOf(held: Gathering, userId: string): GuestEntry {
  const entry = held.guests.find(({ user_id: id }) => id === userId);
  if (entry === undefined) {
    throw new Error(`${userId} is not on ${held.id}'s list.`);
  }
  return entry;
}

const refuse = (status: number, detail: string): Response => HttpResponse.json({ detail }, { status });

const NewSchema = z.object({
  title: z.string(),
  place: z.string().nullish(),
  details: z.string().nullish(),
  starts_at: z.string(),
  ends_at: z.string(),
  capacity: z.number().nullish(),
  guests_see_each_other: z.boolean().optional(),
  user_ids: z.array(z.string()).optional(),
});
const ChangeSchema = NewSchema.omit({ user_ids: true }).partial();
const AnswerSchema = z.object({ answer: z.enum(ANSWERS), note: z.string().nullish() });
const ProposalSchema = z.object({ starts_at: z.string(), ends_at: z.string(), note: z.string().nullish() });

export function gatheringsHandlers(store: GatheringsStore = gatheringsFixture(), viewer: string = ME): RequestHandler[] {
  const lookup = (id: string | readonly string[] | undefined): Gathering | undefined =>
    store.gatherings.find((row) => row.id === id);
  const visible = (held: Gathering | undefined): held is Gathering =>
    held !== undefined && (held.host_id === viewer || held.guests.some(({ user_id: id }) => id === viewer));
  const view = (held: Gathering): Gathering => seenBy(held, viewer, store.booked[held.id]);
  const keep = (held: Gathering, bump: boolean): Response => {
    const next = seated(bump ? { ...held, updated_at: versionStamp() } : held);
    store.gatherings = store.gatherings.map((row) => (row.id === next.id ? next : row));
    return HttpResponse.json(view(next));
  };
  /** Finds the gathering the user may see, refusing a stale If-Match, a guest acting as host, and one called off or over. */
  const acting = (
    request: Request,
    id: string | readonly string[] | undefined,
    as: 'host' | 'guest' | 'calling off',
  ): { held: Gathering } | { refused: Response } => {
    const held = lookup(id);
    if (!visible(held)) {
      return { refused: notFound() };
    }
    const stale = refuseStale(request, view(held));
    if (stale !== null) {
      return { refused: stale };
    }
    if (as !== 'guest' && held.host_id !== viewer) {
      return { refused: refuse(HTTP_FORBIDDEN, 'Only the host may do that') };
    }
    if (as === 'guest' && held.host_id === viewer) {
      return { refused: refuse(HTTP_CONFLICT, 'The host neither answers nor proposes') };
    }
    if ((held.cancelled_at ?? null) !== null && as !== 'calling off') {
      return { refused: refuse(HTTP_CONFLICT, 'It was called off') };
    }
    return { held };
  };

  return [
    http.get(`*${GATHERINGS_ENDPOINT}/mine`, ({ request }) => {
      const past = new URL(request.url).searchParams.get('past') === 'true';
      const now = Date.now();
      const mine = store.gatherings
        .filter(visible)
        .filter((held) => new Date(held.ends_at).getTime() <= now === past)
        .sort((a, b) => (past ? b.starts_at.localeCompare(a.starts_at) : a.starts_at.localeCompare(b.starts_at)));
      return HttpResponse.json({ gatherings: mine.map(view) });
    }),
    http.post(`*${GATHERINGS_ENDPOINT}`, async ({ request }) => {
      const body = NewSchema.parse(await request.json());
      const made = stored({
        id: `g-${String(store.gatherings.length + 1)}`,
        title: body.title,
        place: body.place ?? null,
        details: body.details ?? null,
        starts_at: body.starts_at,
        ends_at: body.ends_at,
        capacity: body.capacity ?? null,
        guests_see_each_other: body.guests_see_each_other ?? false,
        host_id: viewer,
        guests: (body.user_ids ?? []).map((id) => guest(id, 'invited')),
        created_at: versionStamp(),
        updated_at: versionStamp(),
      });
      store.gatherings = [...store.gatherings, made];
      return HttpResponse.json(view(made), { status: 201 });
    }),
    http.get(`*${GATHERINGS_ENDPOINT}/:id`, ({ params: { id } }) => {
      const held = lookup(id);
      return visible(held) ? HttpResponse.json(view(held)) : notFound();
    }),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/details`, async ({ request, params: { id } }) => {
      const found = acting(request, id, 'host');
      if ('refused' in found) {
        return found.refused;
      }
      const changes = ChangeSchema.parse(await request.json());
      const moved =
        (changes.starts_at !== undefined && changes.starts_at !== found.held.starts_at) ||
        (changes.ends_at !== undefined && changes.ends_at !== found.held.ends_at);
      const guests = moved
        ? found.held.guests.map((entry) => ({ ...entry, answer: 'invited' as const }))
        : found.held.guests;
      const was = found.held;
      return keep(
        {
          ...was,
          title: changes.title ?? was.title,
          place: changes.place === undefined ? was.place : changes.place,
          details: changes.details === undefined ? was.details : changes.details,
          starts_at: changes.starts_at ?? was.starts_at,
          ends_at: changes.ends_at ?? was.ends_at,
          capacity: changes.capacity === undefined ? was.capacity : changes.capacity,
          guests_see_each_other: changes.guests_see_each_other ?? was.guests_see_each_other,
          guests,
        },
        true,
      );
    }),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/cancel`, ({ request, params: { id } }) => {
      const found = acting(request, id, 'calling off');
      if ('refused' in found) {
        return found.refused;
      }
      // Called off again: nobody is told, and the calendars that refused are tried again (here, they take it).
      return (found.held.cancelled_at ?? null) === null
        ? keep({ ...found.held, cancelled_at: versionStamp() }, true)
        : keep({ ...found.held, calendars_failed: 0 }, false);
    }),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/invite`, async ({ request, params: { id } }) => {
      const found = acting(request, id, 'host');
      if ('refused' in found) {
        return found.refused;
      }
      const { user_ids: ids } = z.object({ user_ids: z.array(z.string()) }).parse(await request.json());
      const known = new Set(found.held.guests.map(({ user_id: userId }) => userId));
      const added = ids.filter((userId) => !known.has(userId)).map((userId) => guest(userId, 'invited'));
      return keep({ ...found.held, guests: [...found.held.guests, ...added] }, true);
    }),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/uninvite`, async ({ request, params: { id } }) => {
      const found = acting(request, id, 'host');
      if ('refused' in found) {
        return found.refused;
      }
      const { user_id: gone } = z.object({ user_id: z.string() }).parse(await request.json());
      return keep({ ...found.held, guests: found.held.guests.filter(({ user_id: userId }) => userId !== gone) }, true);
    }),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/answer`, async ({ request, params: { id } }) => {
      const found = acting(request, id, 'guest');
      if ('refused' in found) {
        return found.refused;
      }
      const { answer, note } = AnswerSchema.parse(await request.json());
      const guests = found.held.guests.map((entry) =>
        entry.user_id === viewer ? { ...entry, answer, note: note ?? null, answered_at: versionStamp() } : entry,
      );
      return keep({ ...found.held, guests }, false);
    }),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/proposals`, async ({ request, params: { id } }) => {
      const found = acting(request, id, 'guest');
      if ('refused' in found) {
        return found.refused;
      }
      const body = ProposalSchema.parse(await request.json());
      const proposal = {
        id: `p-${String(found.held.proposals.length + 1)}`,
        user_id: viewer,
        starts_at: body.starts_at,
        ends_at: body.ends_at,
        note: body.note ?? null,
        status: 'pending' as const,
        created_at: versionStamp(),
      };
      return keep({ ...found.held, proposals: [...found.held.proposals, proposal] }, false);
    }),
    http.post(
      `*${GATHERINGS_ENDPOINT}/:id/proposals/:proposal/answer`,
      async ({ request, params: { id, proposal: proposalId } }) => {
        const found = acting(request, id, 'host');
        if ('refused' in found) {
          return found.refused;
        }
        const proposal = found.held.proposals.find(({ id: rowId }) => rowId === proposalId);
        if (proposal?.status !== 'pending') {
          return proposal === undefined ? notFound() : refuse(HTTP_CONFLICT, 'That proposal was already answered');
        }
        const { accept } = z.object({ accept: z.boolean() }).parse(await request.json());
        const proposals = found.held.proposals.map((row) =>
          row.id === proposal.id ? { ...row, status: accept ? ('accepted' as const) : ('declined' as const) } : row,
        );
        const moved = accept
          ? {
              starts_at: proposal.starts_at,
              ends_at: proposal.ends_at,
              guests: found.held.guests.map((entry) => ({ ...entry, answer: 'invited' as const })),
            }
          : {};
        return keep({ ...found.held, ...moved, proposals }, accept);
      },
    ),
    http.post(`*${GATHERINGS_ENDPOINT}/:id/book`, ({ request, params: { id } }) => {
      const held = lookup(id);
      if (!visible(held)) {
        return notFound();
      }
      const stale = refuseStale(request, view(held));
      if (stale !== null) {
        return stale;
      }
      store.booked[held.id] = [...(store.booked[held.id] ?? []), viewer];
      return HttpResponse.json({ booked: [viewer], not_booked: [], failed: [] });
    }),
  ];
}
