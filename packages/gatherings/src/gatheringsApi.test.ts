// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { testConfig, withSession } from 'zephyrex/testing';
import { type Call, fetchFrom, recordingFetch, rowOf, writesOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, gatheringsHandlers, ME, seenBy } from './gatherings.mocks';
import { detailsOf, GATHERINGS_ENDPOINT, gatheringsApi, settle, STALE_GATHERING, TOO_MANY_NOTICES } from './gatheringsApi';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const HTTP_TOO_MANY_REQUESTS = 429;
const DINNER = 'g-dinner';
const PICNIC = 'g-picnic';
const PIE = 'Bringing pie';
const FAILED = 'Failed.';

describe('the gatherings API', () => {
  let signOut: () => void = () => undefined;
  let store = gatheringsFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    signOut = withSession();
    store = gatheringsFixture();
    const recorded = recordingFetch(gatheringsHandlers(store));
    calls = recorded.calls;
    vi.stubGlobal('fetch', vi.fn(recorded.fetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    signOut();
  });

  it('answers for the user against the gathering as read, and the answer leaves its version alone', async () => {
    const seen = seenBy(rowOf(store.gatherings, DINNER), ME);
    const answered = await gatheringsApi.answer(client, seen, 'yes', PIE);
    expect(answered.you).toMatchObject({ answer: 'yes', note: PIE, has_place: true });
    expect(answered.updated_at).toBe(seen.updated_at);
    expect(writesOf(calls)).toEqual([
      [
        'POST',
        `${GATHERINGS_ENDPOINT}/${DINNER}/answer`,
        JSON.stringify({ answer: 'yes', note: PIE }),
        `"${seen.updated_at ?? ''}"`,
      ],
    ]);
  });

  it('says in the page’s words when the gathering changed since it was read', async () => {
    const seen = seenBy(rowOf(store.gatherings, PICNIC), ME);
    await gatheringsApi.change(client, seen, { place: 'The river valley' });
    await expect(gatheringsApi.cancel(client, seen)).rejects.toThrow(STALE_GATHERING);
  });

  it('sends a change without whom to invite, and a proposal’s answer to its own path', async () => {
    const seen = seenBy(rowOf(store.gatherings, PICNIC), ME);
    const details = detailsOf({
      title: 'Picnic',
      place: null,
      details: null,
      starts_at: seen.starts_at,
      ends_at: seen.ends_at,
      capacity: null,
      guests_see_each_other: true,
      user_ids: ['u-ada'],
    });
    expect(details).not.toHaveProperty('user_ids');
    const changed = await gatheringsApi.change(client, seen, details);
    const accepted = await gatheringsApi.answerProposal(client, changed, 'p-1', true);
    expect(accepted.starts_at).toBe('2027-06-13T18:00:00Z');
    expect(accepted.guests.map(({ answer }) => answer)).toEqual(['invited', 'invited', 'invited']);
    expect(writesOf(calls).map(([method, path]) => `${method ?? ''} ${path}`)).toEqual([
      `POST ${GATHERINGS_ENDPOINT}/${PICNIC}/details`,
      `POST ${GATHERINGS_ENDPOINT}/${PICNIC}/proposals/p-1/answer`,
    ]);
  });

  it('books it into the user’s calendar, held to the gathering as read', async () => {
    const seen = seenBy(rowOf(store.gatherings, DINNER), ME);
    expect(await gatheringsApi.book(client, seen)).toEqual({ booked: [ME], not_booked: [], failed: [] });
    expect(writesOf(calls)).toEqual([
      [
        'POST',
        `${GATHERINGS_ENDPOINT}/${DINNER}/book`,
        JSON.stringify({ include_guests: false }),
        `"${seen.updated_at ?? ''}"`,
      ],
    ]);
  });

  it('says nothing was saved when it would notify people too often', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fetchFrom([
          http.post(`*${GATHERINGS_ENDPOINT}/:id/invite`, () =>
            HttpResponse.json(
              { detail: 'Too many notices' },
              { status: HTTP_TOO_MANY_REQUESTS, headers: { 'Retry-After': '3600' } },
            ),
          ),
        ]),
      ),
    );
    const seen = seenBy(rowOf(store.gatherings, PICNIC), ME);
    await expect(gatheringsApi.invite(client, seen, ['u-new'])).rejects.toThrow(TOO_MANY_NOTICES);
  });

  it('settles a write into its answer, or the reason it failed in words to show', async () => {
    expect(await settle(Promise.resolve(1), FAILED)).toEqual({ ok: true, value: 1 });
    expect(await settle(Promise.reject(new Error('Called off')), FAILED)).toEqual({ ok: false, problem: 'Called off' });
    expect(await settle(Promise.reject(new Error('')), FAILED)).toEqual({ ok: false, problem: FAILED });
  });
});
