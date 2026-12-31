// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Denial } from './denialsApi';
import { denialHandlers, denialOf, ME, RECORD, TEAM, TEAMMATE } from './denials.mocks';
import { fetchFrom } from '@/testing/msw';

const BASE = 'http://api.test';
const DENIALS = `${BASE}/v1/access-denial`;
const LIST = `${DENIALS}/${RECORD.type}/${RECORD.id}`;
const HTTP_FORBIDDEN = 403;
const HTTP_UNPROCESSABLE = 422;
const HTTP_PRECONDITION_REQUIRED = 428;

const send = (method: string, body?: object, headers: Record<string, string> = {}): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

const deny = (fields: object): object => ({ resource_type: RECORD.type, resource_id: RECORD.id, ...fields });

describe('the denials mock server', () => {
  it('lists one record’s denials, makes one as the server refuses it, and holds a removal to its version', async () => {
    const denials: Denial[] = [denialOf('d1', { team_id: TEAM, deny_view: true })];
    const serve = fetchFrom(denialHandlers(denials));
    await expect((await serve(`${BASE}/v1/extension`, send('GET'))).json()).resolves.toMatchObject({
      extensions: [{ name: 'acl_rbac' }],
    });
    await expect((await serve(LIST, send('GET'))).json()).resolves.toMatchObject({ denials: [{ id: 'd1' }] });
    const refusals = await Promise.all(
      [{ user_id: ME, deny_edit: true }, { user_id: TEAMMATE }, { user_id: TEAMMATE, team_id: TEAM, deny_edit: true }].map(
        async (fields): Promise<number> => (await serve(DENIALS, send('POST', deny(fields)))).status,
      ),
    );
    expect(refusals).toEqual([HTTP_UNPROCESSABLE, HTTP_UNPROCESSABLE, HTTP_UNPROCESSABLE]);
    const made = await serve(DENIALS, send('POST', deny({ user_id: TEAMMATE, deny_copy: true })));
    await expect(made.json()).resolves.toMatchObject({ id: 'denial-1', user_id: TEAMMATE, deny_copy: true });
    expect((await serve(`${DENIALS}/d1`, send('DELETE'))).status).toBe(HTTP_PRECONDITION_REQUIRED);
    const removed = await serve(
      `${DENIALS}/d1`,
      send('DELETE', undefined, { 'If-Match': `"${denials.at(0)?.updated_at ?? ''}"` }),
    );
    await expect(removed.json()).resolves.toEqual({ id: 'd1' });
    expect(denials.map(({ id }) => id)).toEqual(['denial-1']);
  });

  it('answers 403 to everything when the viewer may not share the record', async () => {
    const serve = fetchFrom(denialHandlers([], { mayShare: false }));
    expect((await serve(LIST, send('GET'))).status).toBe(HTTP_FORBIDDEN);
    expect((await serve(DENIALS, send('POST', deny({ user_id: TEAMMATE, deny_edit: true })))).status).toBe(HTTP_FORBIDDEN);
  });
});
