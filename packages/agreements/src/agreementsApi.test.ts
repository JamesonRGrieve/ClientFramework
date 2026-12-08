// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaleWriteError, ZephyrexClient } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { ALEX_ID, agreementsHandlers, emptyAgreementsStore, ME_ID, SAM_ID } from './agreements.mocks';
import { agreementsApi } from './agreementsApi';
import { nth } from './testing.mocks';

describe('agreementsApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts an agreement, writes it, confirms it and deletes it', async () => {
    const store = emptyAgreementsStore();
    vi.stubGlobal('fetch', vi.fn(fetchFrom(agreementsHandlers(store))));
    const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
    const started = await agreementsApi.start(client, { title: 'Us', revisit_on: null, party_user_ids: [ALEX_ID] });
    expect(started.parties.map((p) => p.user_id)).toEqual([ME_ID, ALEX_ID]);
    const added = await agreementsApi.addTerm(client, started, 'rule', 'No phones at dinner');
    const term = nth(added.terms, 0);
    expect(term).toMatchObject({ kind: 'rule', written_by: ME_ID });
    const reworded = await agreementsApi.changeTerm(client, added, term.id, { text: 'No phones at the table' });
    expect(reworded.version).toBe(added.version + 1);
    const confirmed = await agreementsApi.confirm(client, reworded);
    expect(confirmed.parties.find((p) => p.user_id === ME_ID)?.confirmed).toBe(true);
    const renamed = await agreementsApi.change(client, confirmed, { title: 'Ours', revisit_on: '2027-01-01' });
    expect(renamed).toMatchObject({ title: 'Ours', revisit_on: '2027-01-01' });
    const withSam = await agreementsApi.addParty(client, renamed, SAM_ID);
    expect(withSam.parties).toHaveLength(3);
    await agreementsApi.removeParty(client, withSam, SAM_ID);
    const emptied = await agreementsApi.removeTerm(client, withSam, term.id);
    expect(emptied.terms).toEqual([]);
    expect(await agreementsApi.remove(client, emptied)).toEqual([]);
  });

  it('confirms only the version read: 412 with the agreement as it stands when the terms changed', async () => {
    const store = emptyAgreementsStore();
    vi.stubGlobal('fetch', vi.fn(fetchFrom(agreementsHandlers(store))));
    const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
    const read = await agreementsApi.addTerm(
      client,
      await agreementsApi.start(client, { title: 'Us', revisit_on: null, party_user_ids: [ALEX_ID] }),
      'term',
      'Dishes by nine',
    );
    const reworded = await agreementsApi.changeTerm(client, read, nth(read.terms, 0).id, { text: 'Dishes by ten' });
    const refusal = agreementsApi.confirm(client, read);
    await expect(refusal).rejects.toBeInstanceOf(StaleWriteError);
    // The 412 carries the agreement as it stands now.
    await expect(refusal).rejects.toMatchObject({
      current: { terms: [expect.objectContaining({ text: 'Dishes by ten' })] },
    });
    expect(store.agreements[0]?.parties.find((p) => p.user_id === ME_ID)?.confirmed_version).toBeNull();
    // A term route is guarded by the agreement's version too.
    await expect(agreementsApi.removeTerm(client, read, nth(read.terms, 0).id)).rejects.toBeInstanceOf(StaleWriteError);
    expect((await agreementsApi.confirm(client, reworded)).parties.find((p) => p.user_id === ME_ID)?.confirmed).toBe(true);
  });

  it('accepts a confirmation that names no version until set 23, as the server does', async () => {
    const store = emptyAgreementsStore();
    vi.stubGlobal('fetch', vi.fn(fetchFrom(agreementsHandlers(store))));
    const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
    const started = await agreementsApi.start(client, { title: 'Us', revisit_on: null, party_user_ids: [] });
    // As a client from before the guard confirmed: a plain POST, no If-Match. From set 23 this is 428.
    await client.post(`/v1/agreements/${started.id}/confirm`, {});
    expect(store.agreements[0]?.parties[0]?.confirmed_version).toBe(started.version);
  });
});
