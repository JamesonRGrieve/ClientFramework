// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { AdminApi } from './admin';
import { ApiClient } from './client';

const HTTP_OK = 200;

/** An AdminApi whose every request is answered {}; each call's method and URL are recorded. */
function recording(): { admin: AdminApi; sent: string[] } {
  const sent: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    sent.push(`${init?.method ?? 'GET'} ${input instanceof Request ? input.url : input.toString()}`);
    return Promise.resolve(new Response('{}', { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } }));
  });
  return { admin: new AdminApi(new ApiClient({ baseUrl: '', fetchImpl })), sent };
}

describe('AdminApi', () => {
  it('lists the dead letters with the query as given', async () => {
    const { admin, sent } = recording();
    await admin.listDlq();
    await admin.listDlq({ extension: 'email', page: 2 });
    expect(sent).toEqual(['GET /admin/dlq', 'GET /admin/dlq?extension=email&page=2']);
  });

  it('replays and discards one entry by POST, its id encoded', async () => {
    const { admin, sent } = recording();
    await admin.replayDlq('a/b');
    await admin.discardDlq('a/b');
    expect(sent).toEqual(['POST /admin/dlq/a%2Fb/replay', 'POST /admin/dlq/a%2Fb/discard']);
  });

  it('lists the failed services, and resets one by POST, its name encoded', async () => {
    const { admin, sent } = recording();
    await admin.listServices();
    await admin.resetService('mail queue');
    expect(sent).toEqual(['GET /admin/services', 'POST /admin/services/mail%20queue/reset']);
  });
});
