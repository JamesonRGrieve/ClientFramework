// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import type { SWRResponse } from 'swr';
import {
  ApiError,
  type ProviderInstance,
  RateLimitError,
  useClient,
  useList,
  useProtectedKey,
  useProviderInstances,
  useProviders,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { z } from 'zod';

export const TUNING_JOB_ENDPOINT = '/v1/tuning_job';

/** The server's fine-tuning providers: an account is a provider instance of one of these. */
export const TUNING_PROVIDERS: readonly string[] = ['openai_fine_tuning'];

/** The server's cap on a dataset, which arrives in the request body. */
export const MAX_DATASET_BYTES = 10_485_760; // 10 MiB
/** The server's caps on a suffix and a model name. */
export const MAX_SUFFIX_CHARACTERS = 64;
export const MAX_MODEL_CHARACTERS = 256;
/** Rows per page of events, checkpoints and an account's jobs, as the server defaults them. */
export const EVENTS_PAGE = 20;
export const CHECKPOINTS_PAGE = 10;
export const PROVIDER_JOBS_PAGE = 20;

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;
/** The server's 502 detail when the provider refused the account's API key (BLL_AI_Tuning). */
export const KEY_REFUSED = "The provider refused this account's API key";

const optionalText = z.string().nullable().optional();
const optionalCount = z.number().int().nullable().optional();
const Hyperparameters = z.record(z.string(), z.unknown()).nullable().optional();

/**
 * A fine-tuning job as last recorded here. The provider is the source of truth: a refresh reads it
 * again. Only the server writes it (submit, refresh, cancel); there is no edit or delete.
 */
export const TuningJobSchema = z.object({
  id: z.string(),
  user_id: optionalText,
  provider: z.string(),
  provider_instance_id: z.string(),
  provider_job_id: z.string(),
  base_model: z.string(),
  training_file_id: optionalText,
  validation_file_id: optionalText,
  suffix: optionalText,
  /** The provider's own status: validating_files, queued, running, succeeded, failed or cancelled on OpenAI. */
  status: z.string(),
  /** The tuned model's name, once the job succeeds: use it as an ai instance's model. */
  fine_tuned_model: optionalText,
  error: optionalText,
  trained_tokens: optionalCount,
  hyperparameters: Hyperparameters,
  finished_at: optionalText,
  refreshed_at: z.string(),
  // The row's version, sent back verbatim as If-Match on a refresh or cancel.
  created_at: optionalText,
  updated_at: optionalText,
});
export type TuningJob = z.infer<typeof TuningJobSchema>;

/** A job as the provider lists it on an account, made here or not. */
export const ProviderJobSchema = z.object({
  provider_job_id: z.string(),
  base_model: z.string(),
  status: z.string(),
  fine_tuned_model: optionalText,
  training_file_id: optionalText,
  validation_file_id: optionalText,
  error: optionalText,
  trained_tokens: optionalCount,
  hyperparameters: Hyperparameters,
  finished_at: optionalText,
});
export type ProviderJob = z.infer<typeof ProviderJobSchema>;

export const JobEventSchema = z.object({
  id: optionalText,
  created_at: optionalText,
  level: optionalText,
  message: optionalText,
  type: optionalText,
  data: z.unknown().optional(),
});
export type JobEvent = z.infer<typeof JobEventSchema>;

export const JobCheckpointSchema = z.object({
  id: optionalText,
  created_at: optionalText,
  /** Usable as a model name, as a tuned model is. */
  model: optionalText,
  step: optionalCount,
  metrics: z.record(z.string(), z.unknown()).default({}),
});
export type JobCheckpoint = z.infer<typeof JobCheckpointSchema>;

/** One page of a provider's list, newest first; the next page starts after the last row's id. */
export interface Page<T> {
  data: T[];
  has_more: boolean;
}
const pageOf = <T>(row: z.ZodType<T>): z.ZodType<Page<T>> => z.object({ data: z.array(row), has_more: z.boolean() });
const EventsPageSchema = pageOf(JobEventSchema);
const CheckpointsPageSchema = pageOf(JobCheckpointSchema);
const ProviderJobsPageSchema = pageOf(ProviderJobSchema);
const JobEnvelopeSchema = z.object({ tuning_job: TuningJobSchema });

/** What a new job is made from (the server's SubmitTuningJob). A type: it is sent as a JSON body. */
export type NewTuningJob = {
  provider_instance_id: string;
  base_model: string;
  /** Chat-format JSONL, one example a line. */
  training_data: string;
  validation_data?: string;
  suffix?: string;
  n_epochs?: number;
  batch_size?: number;
  learning_rate_multiplier?: number;
  seed?: number;
};

const jobPath = (id: string): string => `${TUNING_JOB_ENDPOINT}/${encodeURIComponent(id)}`;
const pageParams = (after: string | null, limit: number): Record<string, string> => ({
  ...(after === null ? {} : { after }),
  limit: String(limit),
});

/** The user's jobs as last recorded, newest first. */
export function useTuningJobs(): SWRResponse<TuningJob[], Error, undefined> {
  return useList(TUNING_JOB_ENDPOINT, 'tuning_jobs', TuningJobSchema, {
    sort: (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''),
  });
}

/** One job, or `null` when it doesn't exist or isn't the user's to see (the server answers 404 for both). */
export function useTuningJob(id: string): SWRResponse<TuningJob | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<TuningJob | null>(useProtectedKey(jobPath(id)), async () => {
    try {
      return JobEnvelopeSchema.parse(await client.get(jobPath(id))).tuning_job;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/** Where a provider's paged list is read: its route, its page size, and how a page reads. */
export interface PageSource<T> {
  path: string;
  limit: number;
  schema: z.ZodType<Page<T>>;
}

/** The job's events at its provider, newest first. */
export const jobEvents = (jobId: string): PageSource<JobEvent> => ({
  path: `${jobPath(jobId)}/events`,
  limit: EVENTS_PAGE,
  schema: EventsPageSchema,
});

/** The job's checkpoints, newest first. */
export const jobCheckpoints = (jobId: string): PageSource<JobCheckpoint> => ({
  path: `${jobPath(jobId)}/checkpoints`,
  limit: CHECKPOINTS_PAGE,
  schema: CheckpointsPageSchema,
});

/** Every job on account `instanceId` as its provider lists them, jobs made elsewhere too. */
export const accountJobs = (instanceId: string): PageSource<ProviderJob> => ({
  path: `${TUNING_JOB_ENDPOINT}/account/${encodeURIComponent(instanceId)}/jobs`,
  limit: PROVIDER_JOBS_PAGE,
  schema: ProviderJobsPageSchema,
});

/** The page of `source` after the row `after` (null for the first). */
export function useProviderPage<T>(source: PageSource<T>, after: string | null): SWRResponse<Page<T>, Error, undefined> {
  const client = useClient();
  const params = pageParams(after, source.limit);
  return useTypedSWR<Page<T>>(useProtectedKey(source.path, params), async () =>
    source.schema.parse(await client.get(source.path, params)),
  );
}

/** The fine-tuning accounts the user can see: provider instances of a fine-tuning provider. */
export function useTuningAccounts(): { accounts: ProviderInstance[]; isLoading: boolean; error: Error | undefined } {
  const instances = useProviderInstances();
  const providers = useProviders();
  const tuning = new Set((providers.data ?? []).filter(({ name }) => TUNING_PROVIDERS.includes(name)).map(({ id }) => id));
  return {
    accounts: (instances.data ?? []).filter(({ provider_id: provider }) => tuning.has(provider)),
    isLoading: instances.isLoading || providers.isLoading,
    error: instances.error ?? providers.error,
  };
}

/** Uploads the dataset(s) to the account and starts a job: the job as recorded. */
export async function submitTuningJob(client: ZephyrexClient, job: NewTuningJob): Promise<TuningJob> {
  return TuningJobSchema.parse(await client.post(`${TUNING_JOB_ENDPOINT}/submit`, job));
}

/** Reads the job's state from its provider and records it, guarded by the job as the user saw it. */
export async function refreshTuningJob(client: ZephyrexClient, seen: TuningJob): Promise<TuningJob> {
  return TuningJobSchema.parse(await client.postGuarded(`${jobPath(seen.id)}/refresh`, {}, seen));
}

/** Cancels the job at its provider, guarded by the job as the user saw it: the job as recorded. */
export async function cancelTuningJob(client: ZephyrexClient, seen: TuningJob): Promise<TuningJob> {
  return TuningJobSchema.parse(await client.postGuarded(`${jobPath(seen.id)}/cancel`, {}, seen));
}

/**
 * Why a call to the provider failed, in plain words: its rate limit, a refused API key and any other
 * provider failure each say what to do; a refused input says what the server said; a refusal says
 * who may do it. `forbidden` is what a 403 means here.
 */
export function tuningProblem<E>(error: E, forbidden: string): string {
  if (error instanceof RateLimitError || (error instanceof ApiError && error.status === HTTP_TOO_MANY)) {
    return 'The provider is limiting this account’s requests. Wait a minute, then try again.';
  }
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : 'The request failed.';
  }
  if (error.status === HTTP_BAD_GATEWAY) {
    return error.detail === KEY_REFUSED
      ? 'The provider refused this account’s API key. Update the key in the account’s settings, then try again.'
      : 'The provider could not be reached or failed. Try again shortly.';
  }
  if (error.status === HTTP_FORBIDDEN) {
    return forbidden;
  }
  return error.message;
}
