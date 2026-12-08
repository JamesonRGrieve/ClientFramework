// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory entitlements server for the package's tests and stories (never compiled into dist):
// the plan, its seats (each taken back against its version) and the products for sale, with the
// server's refusals for a second seat for one account, a seat for an account the giver
// cannot see and a seat past the plan's.
import { http, HttpResponse, type RequestHandler } from 'msw';
import type { Entitlement } from 'zephyrex';
import { notFound, refuseStale, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import type { PlanProduct, Seat } from './entitlementsApi';

const CONFLICT = 409;
const PAYMENT_REQUIRED = 402;
const NOT_FOUND = 404;
const SeatRequestSchema = z.object({ user_id: z.string() });

/** When the fixture's rows were recorded: their version until a test or story changes one. */
export const FIXTURE_VERSION = '2026-12-01T09:00:00.000001';

export interface EntitlementsStore {
  entitlement: Entitlement;
  seats: Seat[];
  products: PlanProduct[];
  /** Whom the giver cannot see (no shared team): a seat for them is a 404, as on the server. */
  unseen: string[];
}

/** A Team plan with three seats, one given, and a Business plan and extra storage for sale. */
export function entitlementsFixture(): EntitlementsStore {
  return {
    entitlement: {
      plan: 'team',
      features: ['export', 'shared-calendars'],
      limits: { projects: 20, storage_gb: null },
      seats: 3,
      seats_given: 1,
      via_seat_from: null,
    },
    seats: [{ id: 'seat-1', user_id: 'user-sam', created_at: FIXTURE_VERSION, updated_at: null }],
    products: [
      {
        id: 'business',
        plan: 'business',
        amount: '49.00',
        currency: 'USD',
        description: 'Business plan',
        features: ['audit-log', 'export', 'shared-calendars', 'sso'],
      },
      { id: 'team', plan: 'team', amount: '19.00', currency: 'USD', description: 'Team plan', features: ['export'] },
      {
        id: 'group-credits',
        plan: null,
        amount: '5.00',
        currency: 'USD',
        description: 'Group credits',
        features: [],
        needs_subject: true,
      },
    ],
    unseen: [],
  };
}

/** The extension list and the entitlement routes over `store`. */
export function entitlementsHandlers(store: EntitlementsStore = entitlementsFixture()): RequestHandler[] {
  let given = 0;
  const counted = (): Entitlement => ({ ...store.entitlement, seats_given: store.seats.length });
  return [
    http.get('*/v1/extension', () => HttpResponse.json({ extensions: [{ id: 'ext-entitlements', name: 'entitlements' }] })),
    http.get('*/v1/entitlement', () => HttpResponse.json(counted())),
    http.get('*/v1/entitlement/products', () => HttpResponse.json({ products: store.products })),
    http.get('*/v1/entitlement/seats', () => HttpResponse.json({ seats: store.seats })),
    http.post('*/v1/entitlement/seats', async ({ request }) => {
      const { user_id: userId } = SeatRequestSchema.parse(await request.json());
      if (store.unseen.includes(userId)) {
        return HttpResponse.json({ detail: 'User not found' }, { status: NOT_FOUND });
      }
      if (store.seats.some((row) => row.user_id === userId)) {
        return HttpResponse.json({ detail: 'That account already has your seat' }, { status: CONFLICT });
      }
      if (store.seats.length >= store.entitlement.seats) {
        return HttpResponse.json(
          { detail: { limit: 'seats', allowed: store.entitlement.seats, upgrade_to: [] } },
          { status: PAYMENT_REQUIRED },
        );
      }
      given += 1;
      const seat: Seat = { id: `seat-new-${String(given)}`, user_id: userId, created_at: versionStamp(), updated_at: null };
      store.seats = [...store.seats, seat];
      return HttpResponse.json(seat);
    }),
    http.delete('*/v1/entitlement/seats/:seatId', ({ params: { seatId }, request }) => {
      const seat = store.seats.find((row) => row.id === seatId);
      if (seat === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, seat);
      if (refused !== null) {
        return refused;
      }
      store.seats = store.seats.filter((row) => row.id !== seat.id);
      return HttpResponse.json(seat);
    }),
  ];
}
