// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, RateLimitError, useClient } from 'zephyrex';
import { TestWrapper as wrapper } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import {
  CAMPAIGN_FOLDER_ID,
  type CloudStore,
  cloudFixture,
  cloudHandlers,
  NO_SCOPE_DETAIL,
  RECAP_CONTENT,
  RECAP_ID,
} from './cloud.mocks';
import { cloudRefusal, filesPath, GOOGLE_DRIVE, GOOGLE_DRIVE_NAME, readCloudFile, useCloudFiles } from './cloudApi';

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_INTERNAL = 500;
const HTTP_BAD_GATEWAY = 502;
const RETRY_AFTER_MS = 30_000;

const serving = (store: CloudStore = cloudFixture()): void => {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(cloudHandlers(store))));
};

const refusedWith = (status: number, detail: string): ApiError => new ApiError(status, JSON.stringify({ detail }));

describe('filesPath', () => {
  it('asks for the top with no query, and names a folder or a trimmed search only when there is one', () => {
    expect(filesPath(GOOGLE_DRIVE, '', '')).toBe('/v1/cloud/google_drive/files');
    expect(filesPath(GOOGLE_DRIVE, CAMPAIGN_FOLDER_ID, '  ')).toBe(
      `/v1/cloud/google_drive/files?folder=${CAMPAIGN_FOLDER_ID}`,
    );
    expect(filesPath(GOOGLE_DRIVE, '', ' recap & notes ')).toBe('/v1/cloud/google_drive/files?search=recap+%26+notes');
  });
});

describe('useCloudFiles', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists a folder, and the whole Drive’s matches for a search', async () => {
    serving();
    const inFolder = renderHook(() => useCloudFiles(GOOGLE_DRIVE, CAMPAIGN_FOLDER_ID, ''), { wrapper });
    await waitFor(() => {
      expect(inFolder.result.current.data?.map(({ name }) => name)).toEqual(['Session 12 recap']);
    });
    const found = renderHook(() => useCloudFiles(GOOGLE_DRIVE, '', 'list'), { wrapper });
    await waitFor(() => {
      expect(found.result.current.data).toEqual([expect.objectContaining({ name: 'Packing list.txt', is_folder: false })]);
    });
  });

  it('fails with the server’s refusal when the sign-in cannot reach Drive', async () => {
    serving({ ...cloudFixture(), link: 'never' });
    const { result } = renderHook(() => useCloudFiles(GOOGLE_DRIVE, '', ''), { wrapper });
    await waitFor(() => {
      expect(result.current.error).toMatchObject({ status: HTTP_CONFLICT });
    });
  });
});

describe('readCloudFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a file as text', async () => {
    serving();
    const { result } = renderHook(() => useClient(), { wrapper });
    await expect(readCloudFile(result.current, GOOGLE_DRIVE, RECAP_ID)).resolves.toMatchObject({
      name: 'Session 12 recap',
      content: RECAP_CONTENT,
    });
  });

  it('rejects with the server’s refusal', async () => {
    serving({ ...cloudFixture(), link: 'no-scope' });
    const { result } = renderHook(() => useClient(), { wrapper });
    await expect(readCloudFile(result.current, GOOGLE_DRIVE, RECAP_ID)).rejects.toMatchObject({
      status: HTTP_FORBIDDEN,
      detail: NO_SCOPE_DETAIL,
    });
  });
});

describe('cloudRefusal', () => {
  it('asks a user who never linked the service to connect it', () => {
    expect(cloudRefusal(refusedWith(HTTP_CONFLICT, 'Sign in with google'), GOOGLE_DRIVE_NAME)).toEqual({
      kind: 'connect',
      text: 'Connect Google Drive to your account first.',
    });
  });

  it('asks a user whose sign-in cannot read the service to sign in again, in the server’s words', () => {
    expect(cloudRefusal(refusedWith(HTTP_FORBIDDEN, NO_SCOPE_DETAIL), GOOGLE_DRIVE_NAME)).toEqual({
      kind: 'reconnect',
      text: NO_SCOPE_DETAIL,
    });
  });

  it.each([HTTP_NOT_FOUND, HTTP_UNPROCESSABLE, HTTP_BAD_GATEWAY])('gives a %i in the server’s words', (status) => {
    expect(cloudRefusal(refusedWith(status, 'Google Drive did not answer'), GOOGLE_DRIVE_NAME)).toEqual({
      kind: 'problem',
      text: 'Google Drive did not answer',
    });
  });

  it('says how long to wait when the service is limiting requests', () => {
    expect(cloudRefusal(new RateLimitError(RETRY_AFTER_MS, ''), GOOGLE_DRIVE_NAME).text).toBe(
      'Google Drive is limiting requests. Try again in 30 seconds.',
    );
    expect(cloudRefusal(new RateLimitError(0, ''), GOOGLE_DRIVE_NAME).text).toBe(
      'Google Drive is limiting requests. Try again in a moment.',
    );
  });

  it('falls back to the error’s own message, or a plain sentence', () => {
    expect(cloudRefusal(refusedWith(HTTP_INTERNAL, 'boom'), GOOGLE_DRIVE_NAME).kind).toBe('problem');
    expect(cloudRefusal(new TypeError('Failed to fetch'), GOOGLE_DRIVE_NAME).text).toBe('Failed to fetch');
    expect(cloudRefusal('nothing', GOOGLE_DRIVE_NAME).text).toBe('Google Drive could not be read.');
  });
});
