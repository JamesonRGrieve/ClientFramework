// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from './client';
import { ApiError } from './errors';
import { fetchLiveness, fetchReadiness } from './health';

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_UNAVAILABLE = 503;

/** A client on the template's baseUrl '' answering `status` with `body`, and the URLs it was asked. */
function answering(status: number, body: object): { client: ApiClient; asked: string[] } {
  const asked: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    asked.push(input instanceof Request ? input.url : input.toString());
    const init = { status, headers: { 'Content-Type': 'application/json' } };
    return Promise.resolve(new Response(JSON.stringify(body), init));
  });
  return { client: new ApiClient({ baseUrl: '', fetchImpl }), asked };
}

describe('fetchLiveness', () => {
  it('asks liveness at the app origin, where an exact proxy serves it', async () => {
    const { client, asked } = answering(HTTP_OK, { status: 'ok' });
    expect((await fetchLiveness(client)).data).toEqual({ status: 'ok' });
    expect(asked).toEqual(['/healthz']);
  });
});

describe('fetchReadiness', () => {
  it("asks the root route under /v1, and answers a ready server's body", async () => {
    const { client, asked } = answering(HTTP_OK, { status: 'ready', problems: [] });
    expect((await fetchReadiness(client)).data).toEqual({ status: 'ready', problems: [] });
    expect(asked).toEqual(['/v1/health/readiness']);
  });

  it("answers a not-ready server's 503 as data: its problems, read from the refusal", async () => {
    const problems = ['db_unreachable', 'provider_down:openai'];
    const { client } = answering(HTTP_UNAVAILABLE, { detail: { status: 'not_ready', problems } });
    const answer = await fetchReadiness(client);
    expect(answer.data).toEqual({ status: 'not_ready', problems });
    expect(answer.status).toBe(HTTP_UNAVAILABLE);
  });

  it('throws a 503 that is not a readiness answer, and any other refusal', async () => {
    const shuttingDown = answering(HTTP_UNAVAILABLE, { detail: 'shutting down' }).client;
    await expect(fetchReadiness(shuttingDown)).rejects.toBeInstanceOf(ApiError);
    const missing = answering(HTTP_NOT_FOUND, { detail: 'Not Found' }).client;
    await expect(fetchReadiness(missing)).rejects.toMatchObject({ status: HTTP_NOT_FOUND });
  });
});
