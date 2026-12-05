// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { etagOf, type JsonValue, StaleWriteError, ZephyrexClient } from './client';
import { recordApi } from './recordApi';

const BASE = 'http://api.test';
const ENDPOINT = '/v1/webhook-subscription';
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_PRECONDITION_FAILED = 412;

const RowSchema = z.object({
  id: z.string(),
  target_url: z.string(),
  active: z.boolean(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});
type Row = z.infer<typeof RowSchema>;

const subscriptions = recordApi<Row, { target_url: string; active: boolean }>({
  endpoint: ENDPOINT,
  resource: 'webhook_subscription',
  schema: RowSchema,
});

const row: Row = { id: 'a/b', target_url: 'https://hook.test', active: true, updated_at: '2026-12-01T00:00:00.000001' };
const later: Row = { ...row, active: false, updated_at: '2026-12-02T00:00:00.000001' };

interface Sent {
  url: string;
  method: string;
  body: JsonValue | undefined;
  ifMatch: string | null;
}

/** Answer every request with `status` and `body`; returns what was sent. */
const answer = (status: number, body?: object): Sent[] => {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      sent.push({
        url,
        method: init.method ?? 'GET',
        body: typeof init.body === 'string' ? z.json().parse(JSON.parse(init.body)) : undefined,
        ifMatch: headers.get('If-Match'),
      });
      return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));
    }),
  );
  return sent;
};

const client = new ZephyrexClient({ baseUrl: BASE });

describe('recordApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds a row path with the id encoded', () => {
    expect(subscriptions.path('a/b')).toBe(`${ENDPOINT}/a%2Fb`);
  });

  it('creates a row in its envelope and answers the stored row', async () => {
    const sent = answer(HTTP_OK, { webhook_subscription: row });
    await expect(subscriptions.create(client, { target_url: row.target_url, active: true })).resolves.toEqual(row);
    expect(sent).toEqual([
      {
        url: `${BASE}${ENDPOINT}`,
        method: 'POST',
        body: { webhook_subscription: { target_url: row.target_url, active: true } },
        ifMatch: null,
      },
    ]);
  });

  it('updates only the changes, guarded by the row as read, and answers the stored row', async () => {
    const sent = answer(HTTP_OK, { webhook_subscription: later });
    await expect(subscriptions.update(client, row, { active: false })).resolves.toEqual(later);
    expect(sent).toEqual([
      {
        url: `${BASE}${ENDPOINT}/a%2Fb`,
        method: 'PUT',
        body: { webhook_subscription: { active: false } },
        ifMatch: etagOf(row),
      },
    ]);
  });

  it('refuses an update over a row changed since it was read, with the row as it is now', async () => {
    answer(HTTP_PRECONDITION_FAILED, { current: later });
    const refusal = subscriptions.update(client, row, { active: false });
    await expect(refusal).rejects.toBeInstanceOf(StaleWriteError);
    await expect(refusal).rejects.toHaveProperty('current', later);
  });

  it('deletes a row guarded by its version', async () => {
    const sent = answer(HTTP_NO_CONTENT);
    await expect(subscriptions.remove(client, row)).resolves.toBeUndefined();
    expect(sent.map(({ url, method, ifMatch }) => [url, method, ifMatch])).toEqual([
      [`${BASE}${ENDPOINT}/a%2Fb`, 'DELETE', etagOf(row)],
    ]);
  });

  it('rejects an answer that is not the row in its envelope', async () => {
    answer(HTTP_OK, { subscription: row });
    await expect(subscriptions.create(client, { target_url: row.target_url, active: true })).rejects.toThrow();
  });
});
