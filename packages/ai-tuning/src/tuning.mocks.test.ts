// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  ACCOUNT_ID,
  FIXTURE_VERSION,
  READ_ONLY_ACCOUNT_ID,
  RUNNING_JOB_ID,
  tuningFixture,
  tuningHandlers,
} from './tuning.mocks';

const BASE = 'http://localhost:1996';
const JOBS = `${BASE}/v1/tuning_job`;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_PRECONDITION_FAILED = 412;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;
const LOADED = `"${FIXTURE_VERSION}"`;

const post = (body: object, ifMatch?: string): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: ifMatch === undefined ? {} : { 'If-Match': ifMatch },
});
const submission = (account: string, training = '{"messages":[]}'): RequestInit =>
  post({ provider_instance_id: account, base_model: 'gpt-4o-mini', training_data: training });

describe('the mock fine-tuning server', () => {
  it('starts a job on an account the user may spend, and refuses one they may only see', async () => {
    const store = tuningFixture();
    const serve = fetchFrom(tuningHandlers(store));
    expect((await serve(`${JOBS}/submit`, submission(ACCOUNT_ID))).status).toBe(HTTP_OK);
    expect(store.jobs[0]?.status).toBe('validating_files');
    expect((await serve(`${JOBS}/submit`, submission(READ_ONLY_ACCOUNT_ID))).status).toBe(HTTP_FORBIDDEN);
    expect((await serve(`${JOBS}/submit`, submission(ACCOUNT_ID, ' '))).status).toBe(HTTP_BAD_REQUEST);
    expect((await serve(`${JOBS}/account/${READ_ONLY_ACCOUNT_ID}/jobs`)).status).toBe(HTTP_FORBIDDEN);
  });

  it('holds a refresh or cancel to the version it sends, and acts without one, as the server does', async () => {
    const store = tuningFixture();
    const serve = fetchFrom(tuningHandlers(store));
    const cancel = `${JOBS}/${RUNNING_JOB_ID}/cancel`;
    expect((await serve(`${JOBS}/${RUNNING_JOB_ID}/refresh`, post({}, LOADED))).status).toBe(HTTP_OK);
    expect((await serve(cancel, post({}, LOADED))).status).toBe(HTTP_PRECONDITION_FAILED);
    expect((await serve(cancel, post({}))).status).toBe(HTTP_OK);
    expect(store.jobs.find(({ id }) => id === RUNNING_JOB_ID)?.status).toBe('cancelled');
    expect((await serve(`${JOBS}/gone/cancel`, post({}))).status).toBe(HTTP_NOT_FOUND);
  });

  it('answers as the server maps the provider’s failures', async () => {
    const store = tuningFixture();
    const serve = fetchFrom(tuningHandlers(store));
    const events = `${JOBS}/${RUNNING_JOB_ID}/events`;
    store.mood = 'limited';
    expect((await serve(events)).status).toBe(HTTP_TOO_MANY);
    store.mood = 'key-refused';
    expect(await (await serve(events)).json()).toEqual({ detail: "The provider refused this account's API key" });
    store.mood = 'down';
    expect((await serve(`${JOBS}/submit`, submission(ACCOUNT_ID))).status).toBe(HTTP_BAD_GATEWAY);
  });
});
