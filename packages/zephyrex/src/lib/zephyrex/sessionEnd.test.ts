// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { isStepUpRequired } from '../api/stepUp';
import { ZephyrexClient } from './client';
import { answerUnauthorized, SIGNED_OUT_MESSAGE } from './sessionEnd';
import type * as SessionEnd from './sessionEnd';
import { SESSION_CHANGED_EVENT } from './sessionSignal';
import { useUpload } from './useUpload';
import { fakeXhr } from '@/testing/fakeXhr';
import { TestWrapper } from '@/testing/TestWrapper';

// The real helper, watched: both callers must answer a 401 through it.
vi.mock('./sessionEnd', async (importOriginal) => {
  const actual = await importOriginal<typeof SessionEnd>();
  return { ...actual, answerUnauthorized: vi.fn(actual.answerUnauthorized) };
});

const HTTP_UNAUTHORIZED = 401;
const ENDED = JSON.stringify({ detail: 'Not signed in' });
const UPLOAD_ENDED = JSON.stringify({ detail: 'Not signed in, so the file was not kept' });
const STEP_UP = JSON.stringify({ detail: { code: 'step_up_required', message: 'Sign in again', max_age_seconds: 900 } });

/** Watches the page's two notices of an ended session: the worker's message and the readers' event. */
function watchNotices(): { posted: ReturnType<typeof vi.fn>; told: ReturnType<typeof vi.fn>; stop: () => void } {
  const posted = vi.fn();
  const told = vi.fn();
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: { controller: { postMessage: posted } } });
  window.addEventListener(SESSION_CHANGED_EVENT, told);
  return { posted, told, stop: () => window.removeEventListener(SESSION_CHANGED_EVENT, told) };
}

describe('answerUnauthorized', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(answerUnauthorized).mockClear();
  });

  it('returns a step-up refusal and tells no one', () => {
    const notices = watchNotices();
    expect(isStepUpRequired(answerUnauthorized(STEP_UP, 'csrf-step-up'))).toBe(true);
    notices.stop();
    expect(notices.posted).not.toHaveBeenCalled();
    expect(notices.told).not.toHaveBeenCalled();
  });

  it('tells the readers of every ended session, and the worker once per session', () => {
    const notices = watchNotices();
    expect(answerUnauthorized(ENDED, 'csrf-unit-ada')).toBeNull();
    expect(answerUnauthorized(ENDED, 'csrf-unit-ada')).toBeNull();
    expect(answerUnauthorized(ENDED, 'csrf-unit-bea')).toBeNull();
    notices.stop();
    expect(notices.told).toHaveBeenCalledTimes(3);
    expect(notices.posted.mock.calls).toEqual([[SIGNED_OUT_MESSAGE], [SIGNED_OUT_MESSAGE]]);
  });

  it('is how both ZephyrexClient and useUpload answer a 401', async () => {
    document.cookie = 'zx_csrf=csrf-both; path=/';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response(ENDED, { status: HTTP_UNAUTHORIZED }))),
    );
    await expect(new ZephyrexClient({ baseUrl: '' }).get('/v1/user')).rejects.toMatchObject({
      status: HTTP_UNAUTHORIZED,
    });
    expect(vi.mocked(answerUnauthorized).mock.calls).toEqual([[ENDED, 'csrf-both']]);

    // The upload's own answer, told apart from any read the wrapper's provider sends.
    vi.stubGlobal('XMLHttpRequest', fakeXhr(HTTP_UNAUTHORIZED, UPLOAD_ENDED).Xhr);
    const request = { path: (): string => '/v1/asset/upload', body: (file: File): File => file, answer: z.object({}) };
    const { result } = renderHook(() => useUpload(request), { wrapper: TestWrapper });
    await act(async () => {
      expect(await result.current.upload(new File(['1'], 'one.txt'))).toBeNull();
    });
    expect(vi.mocked(answerUnauthorized).mock.calls).toContainEqual([UPLOAD_ENDED, 'csrf-both']);
    document.cookie = 'zx_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });
});
