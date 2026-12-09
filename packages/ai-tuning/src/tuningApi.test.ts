// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, RateLimitError, StaleWriteError, ZephyrexClient } from 'zephyrex';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { type Call, recordingFetch, writesOf } from 'zephyrex/testing/msw';
import {
  ACCOUNT_ID,
  DONE_JOB_ID,
  FIXTURE_VERSION,
  jobOf,
  RUNNING_JOB_ID,
  tuningFixture,
  tuningHandlers,
} from './tuning.mocks';
import {
  accountJobs,
  cancelTuningJob,
  EVENTS_PAGE,
  jobCheckpoints,
  jobEvents,
  KEY_REFUSED,
  refreshTuningJob,
  submitTuningJob,
  tuningProblem,
  useProviderPage,
  useTuningAccounts,
  useTuningJob,
  useTuningJobs,
} from './tuningApi';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;
const FORBIDDEN = 'not yours';
const ANY_DETAIL = '{"detail":"x"}';

describe('the fine-tuning API', () => {
  let store = tuningFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    store = tuningFixture();
    const recorded = recordingFetch(tuningHandlers(store));
    calls = recorded.calls;
    vi.stubGlobal('fetch', vi.fn(recorded.fetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the jobs, one job or null, and only the fine-tuning accounts', async () => {
    const all = renderHook(() => useTuningJobs(), { wrapper: TestWrapper }).result;
    await waitFor(() => {
      expect(all.current.data?.map(({ id }) => id)).toEqual([RUNNING_JOB_ID, DONE_JOB_ID]);
    });
    const gone = renderHook(() => useTuningJob('gone'), { wrapper: TestWrapper }).result;
    await waitFor(() => {
      expect(gone.current.data).toBeNull();
    });
    const accounts = renderHook(() => useTuningAccounts(), { wrapper: TestWrapper }).result;
    await waitFor(() => {
      expect(accounts.current.accounts.map(({ name }) => name)).toEqual(['Research account', 'Shared account']);
    });
  });

  it('reads a provider list a page at a time, the next page after the last row', async () => {
    const first = renderHook(() => useProviderPage(jobEvents(RUNNING_JOB_ID), null), { wrapper: TestWrapper }).result;
    await waitFor(() => {
      expect(first.current.data?.data).toHaveLength(EVENTS_PAGE);
    });
    expect(first.current.data?.has_more).toBe(true);
    const last = first.current.data?.data.at(-1)?.id ?? null;
    const next = renderHook(() => useProviderPage(jobEvents(RUNNING_JOB_ID), last), { wrapper: TestWrapper }).result;
    await waitFor(() => {
      expect(next.current.data?.has_more).toBe(false);
    });
    expect(calls.map(({ url }) => new URL(url).search)).toContain(`?after=${String(last)}&limit=${String(EVENTS_PAGE)}`);
    const checkpoints = renderHook(() => useProviderPage(jobCheckpoints(DONE_JOB_ID), null), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(checkpoints.result.current.data?.data.map(({ step }) => step)).toEqual([200, 100]);
    });
    const onAccount = renderHook(() => useProviderPage(accountJobs(ACCOUNT_ID), null), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(onAccount.result.current.data?.data).toHaveLength(3);
    });
  });

  it('submits a job with only the settings given, unwrapped, and gets the job as recorded', async () => {
    const made = await submitTuningJob(client, {
      provider_instance_id: ACCOUNT_ID,
      base_model: 'gpt-4o-mini-2024-07-18',
      training_data: '{"messages":[]}',
      n_epochs: 2,
    });
    expect(made).toMatchObject({ status: 'validating_files', provider_instance_id: ACCOUNT_ID });
    expect(store.submitted).toEqual([
      {
        provider_instance_id: ACCOUNT_ID,
        base_model: 'gpt-4o-mini-2024-07-18',
        training_data: '{"messages":[]}',
        n_epochs: 2,
      },
    ]);
  });

  it('refreshes and cancels a job guarded by the job as loaded, and refuses a stale one', async () => {
    const loaded = jobOf(store, RUNNING_JOB_ID);
    await refreshTuningJob(client, loaded);
    const cancelled = await cancelTuningJob(client, jobOf(store, RUNNING_JOB_ID));
    expect(cancelled.status).toBe('cancelled');
    expect(writesOf(calls)).toEqual([
      ['POST', `/v1/tuning_job/${RUNNING_JOB_ID}/refresh`, '{}', `"${FIXTURE_VERSION}"`],
      ['POST', `/v1/tuning_job/${RUNNING_JOB_ID}/cancel`, '{}', expect.stringMatching(/^".+"$/)],
    ]);
    await expect(cancelTuningJob(client, loaded)).rejects.toBeInstanceOf(StaleWriteError);
  });

  it('words the provider’s failures: its limit, a refused key, any other failure, and a refusal', () => {
    expect(tuningProblem(new ApiError(HTTP_TOO_MANY, ANY_DETAIL), FORBIDDEN)).toMatch(/^The provider is limiting/);
    expect(tuningProblem(new RateLimitError(0, ANY_DETAIL), FORBIDDEN)).toMatch(/^The provider is limiting/);
    expect(tuningProblem(new ApiError(HTTP_BAD_GATEWAY, JSON.stringify({ detail: KEY_REFUSED })), FORBIDDEN)).toMatch(
      /^The provider refused this account’s API key/,
    );
    expect(tuningProblem(new ApiError(HTTP_BAD_GATEWAY, '{"detail":"timeout"}'), FORBIDDEN)).toMatch(
      /^The provider could not be reached/,
    );
    expect(tuningProblem(new ApiError(HTTP_FORBIDDEN, ANY_DETAIL), FORBIDDEN)).toBe(FORBIDDEN);
    expect(tuningProblem(new ApiError(HTTP_NOT_FOUND, '{"detail":"No such model"}'), FORBIDDEN)).toBe('No such model');
    expect(tuningProblem(new Error('offline'), FORBIDDEN)).toBe('offline');
  });
});
