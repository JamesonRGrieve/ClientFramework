// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { isStepUpRequired } from '../api/stepUp';
import { ApiError } from './client';
import { SESSION_CHANGED_EVENT } from './sessionSignal';
import { type UploadRequest, useUpload } from './useUpload';
import { fakeXhr } from '@/testing/fakeXhr';
import { nth } from '@/testing/nth';
import { TestWrapper } from '@/testing/TestWrapper';

const HTTP_CREATED = 201;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_LARGE = 413;
const SIZE = 8;
const HALF = 4;
const CREATED_A1 = JSON.stringify({ id: 'a1' });

/** A file going up as its own bytes, named in the query, as the attachments extension takes it. */
const RAW: UploadRequest<{ id: string }> = {
  path: (file) => `/v1/asset/upload?name=${encodeURIComponent(file.name)}`,
  body: (file) => file,
  headers: (file) => ({ 'Content-Type': file.type }),
  answer: z.object({ id: z.string() }),
};

const picture = new File(['12345678'], 'map of terra.png', { type: 'image/png' });

/** An XMLHttpRequest that answers only when the test says, and can be aborted, as a browser's can. */
class HeldXhr extends EventTarget {
  static made: HeldXhr[] = [];
  readonly upload = new EventTarget();
  status = 0;
  statusText = '';
  responseText = '';
  url = '';
  aborted = false;

  constructor() {
    super();
    HeldXhr.made.push(this);
  }

  open(_method: string, url: string): void {
    this.url = url;
  }

  setRequestHeader(): void {
    // Headers are checked against fakeXhr; this fake only holds the answer back.
  }

  send(): void {
    this.status = 0;
  }

  abort(): void {
    this.aborted = true;
    this.dispatchEvent(new Event('abort'));
  }

  progress(loaded: number): void {
    this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total: SIZE }));
  }

  answer(status: number, body: string): void {
    this.status = status;
    this.responseText = body;
    this.dispatchEvent(new Event('load'));
  }
}

function held(): void {
  HeldXhr.made = [];
  vi.stubGlobal('XMLHttpRequest', HeldXhr);
}

/** What the hook's upload failed with. */
async function failure(status: number, body: string): Promise<Error | null> {
  vi.stubGlobal('XMLHttpRequest', fakeXhr(status, body).Xhr);
  const { result } = renderHook(() => useUpload(RAW), { wrapper: TestWrapper });
  await act(async () => {
    expect(await result.current.upload(picture)).toBeNull();
  });
  expect(result.current.uploading).toBe(false);
  return result.current.error;
}

describe('useUpload', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = 'zx_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('sends the file as the request says, with the CSRF token, and reports full progress', async () => {
    document.cookie = 'zx_csrf=token-2; path=/';
    const fake = fakeXhr(HTTP_CREATED, CREATED_A1);
    vi.stubGlobal('XMLHttpRequest', fake.Xhr);
    const { result } = renderHook(() => useUpload(RAW), { wrapper: TestWrapper });
    let answered: { id: string } | null = null;
    await act(async () => {
      answered = await result.current.upload(picture);
    });
    expect(answered).toEqual({ id: 'a1' });
    const sent = nth(fake.sent, 0);
    expect(sent.url).toMatch(/\/v1\/asset\/upload\?name=map%20of%20terra\.png$/);
    expect(sent.headers).toEqual({ 'Content-Type': 'image/png', 'X-CSRF-Token': 'token-2' });
    expect(sent.body).toBe(picture);
    expect(result.current.progress).toEqual({ loaded: 8, total: 8, percent: 100 });
    expect(result.current.uploading).toBe(false);
  });

  it('refuses an answer the request does not describe', async () => {
    expect((await failure(HTTP_CREATED, JSON.stringify({ url: '/f/1' })))?.message).toMatch(/not an upload result/);
  });

  it('refuses an answer that is not JSON as not an upload result, not as a parse error', async () => {
    const error = await failure(HTTP_CREATED, '<html>Saved</html>');
    expect(error?.message).toBe('Upload failed: the server’s answer was not an upload result');
  });

  it('says why the server refused the file, as an ApiError', async () => {
    const error = await failure(HTTP_TOO_LARGE, JSON.stringify({ detail: 'The file is over the 25 MB limit' }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: HTTP_TOO_LARGE, message: 'The file is over the 25 MB limit' });
  });

  it('reports a step-up as such, and leaves the session as it was', async () => {
    // A session of its own, so a post here can't be one another test's session already made.
    document.cookie = 'zx_csrf=csrf-upload-step-up; path=/';
    const told = vi.fn();
    const posted = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: { controller: { postMessage: posted } } });
    window.addEventListener(SESSION_CHANGED_EVENT, told);
    const body = JSON.stringify({
      detail: { code: 'step_up_required', message: 'Sign in again', max_age_seconds: 900 },
    });
    const error = await failure(HTTP_UNAUTHORIZED, body);
    window.removeEventListener(SESSION_CHANGED_EVENT, told);
    expect(isStepUpRequired(error)).toBe(true);
    expect(told).not.toHaveBeenCalled();
    // No purge either: the worker's cached answers belong to a session that still stands.
    expect(posted).not.toHaveBeenCalled();
  });

  it('tells the page an ended session ended, as ZephyrexClient does', async () => {
    document.cookie = 'zx_csrf=csrf-upload-ended; path=/';
    const told = vi.fn();
    const posted = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: { controller: { postMessage: posted } } });
    window.addEventListener(SESSION_CHANGED_EVENT, told);
    const error = await failure(HTTP_UNAUTHORIZED, JSON.stringify({ detail: 'Not signed in' }));
    window.removeEventListener(SESSION_CHANGED_EVENT, told);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: HTTP_UNAUTHORIZED, message: 'Not signed in' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(posted.mock.calls).toEqual([[{ type: 'zephyrex:signed-out' }]]);
  });

  it('stops an upload still going when the component unmounts', async () => {
    held();
    const { result, unmount } = renderHook(() => useUpload(RAW), { wrapper: TestWrapper });
    let pending: Promise<{ id: string } | null> = Promise.resolve(null);
    act(() => {
      pending = result.current.upload(picture);
    });
    const xhr = nth(HeldXhr.made, 0);
    unmount();
    expect(xhr.aborted).toBe(true);
    expect(await pending).toBeNull();
  });

  it('cancels every upload still going: each answers null, and none is an error', async () => {
    held();
    const { result } = renderHook(() => useUpload(RAW), { wrapper: TestWrapper });
    let first: Promise<{ id: string } | null> = Promise.resolve(null);
    let second: Promise<{ id: string } | null> = Promise.resolve(null);
    act(() => {
      first = result.current.upload(picture);
      second = result.current.upload(picture);
    });
    expect(result.current.uploading).toBe(true);
    await act(async () => {
      result.current.cancel();
      expect(await first).toBeNull();
      expect(await second).toBeNull();
    });
    expect(HeldXhr.made.map((xhr) => xhr.aborted)).toEqual([true, true]);
    expect(result.current).toMatchObject({ uploading: false, progress: null, error: null });
  });

  it('stays uploading until every upload ends, and keeps the latest one’s progress and error', async () => {
    held();
    const { result } = renderHook(() => useUpload(RAW), { wrapper: TestWrapper });
    let first: Promise<{ id: string } | null> = Promise.resolve(null);
    let second: Promise<{ id: string } | null> = Promise.resolve(null);
    act(() => {
      first = result.current.upload(picture);
      second = result.current.upload(picture);
    });
    const [earlier, later] = [nth(HeldXhr.made, 0), nth(HeldXhr.made, 1)];
    act(() => {
      later.progress(HALF);
      earlier.progress(SIZE);
    });
    await act(async () => {
      earlier.answer(HTTP_TOO_LARGE, JSON.stringify({ detail: 'Too large' }));
      expect(await first).toBeNull();
    });
    // The earlier one ended, and failed: the later one is still going, and its state stands.
    expect(result.current).toMatchObject({
      uploading: true,
      progress: { loaded: HALF, total: SIZE, percent: 50 },
      error: null,
    });
    await act(async () => {
      later.answer(HTTP_CREATED, CREATED_A1);
      expect(await second).toEqual({ id: 'a1' });
    });
    expect(result.current.uploading).toBe(false);
  });
});
