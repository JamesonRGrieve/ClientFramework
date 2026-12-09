// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fetchFrom } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  CAMPAIGN_FOLDER_ID,
  cloudFixture,
  cloudHandlers,
  NEVER_LINKED_DETAIL,
  NO_SCOPE_DETAIL,
  PACKING_CONTENT,
  PACKING_ID,
  RECAP_ID,
} from './cloud.mocks';

const DRIVE = 'http://localhost:1996/v1/cloud/google_drive';
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;

const ListedSchema = z.object({ files: z.array(z.object({ name: z.string() })) });

const names = async (response: Response): Promise<string[]> =>
  ListedSchema.parse(await response.json()).files.map(({ name }) => name);

describe('cloudHandlers', () => {
  it('lists every readable file at the top, folders first, then the newest', async () => {
    const answer = fetchFrom(cloudHandlers(cloudFixture()));
    const top = await answer(`${DRIVE}/files`);
    expect(top.status).toBe(HTTP_OK);
    expect(await names(top)).toEqual(['Campaign notes', 'Packing list.txt', 'Session 12 recap']);
  });

  it('lists a folder’s own files, and matches a search by name', async () => {
    const answer = fetchFrom(cloudHandlers(cloudFixture()));
    expect(await names(await answer(`${DRIVE}/files?folder=${CAMPAIGN_FOLDER_ID}`))).toEqual(['Session 12 recap']);
    expect(await names(await answer(`${DRIVE}/files?search=packing`))).toEqual(['Packing list.txt']);
    const long = await answer(`${DRIVE}/files?search=${'a'.repeat(201)}`);
    expect(long.status).toBe(HTTP_UNPROCESSABLE);
  });

  it('reads a file as text, and refuses an id Drive could not hold', async () => {
    const answer = fetchFrom(cloudHandlers(cloudFixture()));
    const read = await answer(`${DRIVE}/file?path=${PACKING_ID}`);
    expect(await read.json()).toMatchObject({ file: { path: PACKING_ID, content: PACKING_CONTENT } });
    expect((await answer(`${DRIVE}/file?path=${encodeURIComponent('../etc')}`)).status).toBe(HTTP_UNPROCESSABLE);
    expect((await answer(`${DRIVE}/file?path=${CAMPAIGN_FOLDER_ID}`)).status).toBe(HTTP_UNPROCESSABLE);
    expect((await answer(`${DRIVE}/file?path=gone`)).status).toBe(HTTP_BAD_GATEWAY);
  });

  it('never lists the stored parents or text', async () => {
    const answer = fetchFrom(cloudHandlers(cloudFixture()));
    const body = JSON.stringify(await (await answer(`${DRIVE}/files`)).json());
    expect(body).not.toContain('parents');
    expect(body).not.toContain('content');
    expect(body).toContain(RECAP_ID);
  });

  it('serves only google_drive, and refuses a sign-in that cannot reach it', async () => {
    const s3 = await fetchFrom(cloudHandlers(cloudFixture()))('http://localhost:1996/v1/cloud/s3/files');
    expect(s3.status).toBe(HTTP_NOT_FOUND);
    const never = await fetchFrom(cloudHandlers({ ...cloudFixture(), link: 'never' }))(`${DRIVE}/files`);
    expect(never.status).toBe(HTTP_CONFLICT);
    expect(await never.json()).toEqual({ detail: NEVER_LINKED_DETAIL });
    const noScope = fetchFrom(cloudHandlers({ ...cloudFixture(), link: 'no-scope' }));
    const scope = await noScope(`${DRIVE}/file?path=${RECAP_ID}`);
    expect(scope.status).toBe(HTTP_FORBIDDEN);
    expect(await scope.json()).toEqual({ detail: NO_SCOPE_DETAIL });
  });

  it('answers as Drive does while it fails', async () => {
    const limited = await fetchFrom(cloudHandlers({ ...cloudFixture(), outage: HTTP_TOO_MANY }))(`${DRIVE}/files`);
    expect(limited.status).toBe(HTTP_TOO_MANY);
    expect(limited.headers.get('Retry-After')).toBe('0');
    const down = await fetchFrom(cloudHandlers({ ...cloudFixture(), outage: HTTP_BAD_GATEWAY }))(`${DRIVE}/files`);
    expect(down.status).toBe(HTTP_BAD_GATEWAY);
  });
});
