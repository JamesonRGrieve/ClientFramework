// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory fine-tuning server for the package's tests and stories (never compiled into dist):
// the user's jobs as recorded, each job's events and checkpoints at the provider, the jobs on each
// account, and how the provider answers (it can limit, refuse the key, or fail).
import { http, HttpResponse, type RequestHandler } from 'msw';
import { notFound, refuseStale, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  CHECKPOINTS_PAGE,
  EVENTS_PAGE,
  type JobCheckpoint,
  type JobEvent,
  KEY_REFUSED,
  type ProviderJob,
  PROVIDER_JOBS_PAGE,
  TUNING_JOB_ENDPOINT,
  type TuningJob,
} from './tuningApi';

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;

/** When the fixture's rows were recorded: their version until a test or story changes one. */
export const FIXTURE_VERSION = '2026-11-02T09:00:00.000001';
const ME_ID = 'u-me';
export const TUNING_PROVIDER_ID = 'prv-tuning';
export const ACCOUNT_ID = 'inst-research';
/** An account the user can see but not spend: submitting on it, or listing its jobs, is refused. */
export const READ_ONLY_ACCOUNT_ID = 'inst-shared';
export const RUNNING_JOB_ID = 'job-running';
export const DONE_JOB_ID = 'job-done';
export const TUNED_MODEL = 'ft:gpt-4o-mini-2024-07-18:acme:support:abc123';
const BASE_MODEL = 'gpt-4o-mini-2024-07-18';
const TRAINED_TOKENS = 48_210;
/** How many events the running job has: more than one page. */
const RUNNING_EVENTS = 25;
const EPOCHS = 3;
/** The finished job's two checkpoints: their steps and training losses. */
const LATE_STEP = 200;
const EARLY_STEP = 100;
const LATE_LOSS = 0.21;
const EARLY_LOSS = 0.43;

/** How the provider answers the next call that reaches it. */
export type ProviderMood = 'ok' | 'limited' | 'key-refused' | 'down';

export interface TuningStore {
  jobs: TuningJob[];
  events: Record<string, JobEvent[]>;
  checkpoints: Record<string, JobCheckpoint[]>;
  /** The jobs on each account as the provider lists them, made here or not. */
  accountJobs: Partial<Record<string, ProviderJob[]>>;
  mood: ProviderMood;
  /** The bodies the user submitted, as sent. */
  submitted: unknown[];
}

const job = (id: string, status: string, extra: Partial<TuningJob>): TuningJob => ({
  id,
  user_id: ME_ID,
  provider: 'openai_fine_tuning',
  provider_instance_id: ACCOUNT_ID,
  provider_job_id: `ftjob-${id}`,
  base_model: BASE_MODEL,
  training_file_id: `file-${id}`,
  validation_file_id: null,
  suffix: 'support',
  status,
  fine_tuned_model: null,
  error: null,
  trained_tokens: null,
  hyperparameters: { n_epochs: EPOCHS },
  finished_at: null,
  refreshed_at: FIXTURE_VERSION,
  created_at: FIXTURE_VERSION,
  updated_at: null,
  ...extra,
});

const event = (index: number): JobEvent => ({
  id: `ev-${String(index)}`,
  created_at: `2026-11-02T09:${String(index).padStart(2, '0')}:00`,
  level: 'info',
  message: `Step ${String(index)}/100: training loss=0.${String(index)}`,
  type: 'metrics',
});

/** A checkpoint the finished job saved at `step`, usable as a model. */
const checkpoint = (step: number, loss: number): JobCheckpoint => ({
  id: `ckpt-${String(step)}`,
  model: `${TUNED_MODEL}:ckpt-step-${String(step)}`,
  step,
  metrics: { train_loss: loss },
});

/** A running job with more events than fit on a page, and a finished one with its tuned model and checkpoints. */
export function tuningFixture(): TuningStore {
  const done = job(DONE_JOB_ID, 'succeeded', {
    fine_tuned_model: TUNED_MODEL,
    trained_tokens: TRAINED_TOKENS,
    finished_at: '2026-11-01T18:30:00',
    created_at: '2026-11-01T09:00:00',
  });
  return {
    jobs: [job(RUNNING_JOB_ID, 'running', {}), done],
    events: {
      [RUNNING_JOB_ID]: Array.from({ length: RUNNING_EVENTS }, (_, index) => event(RUNNING_EVENTS - index)),
      [DONE_JOB_ID]: [{ id: 'ev-done', level: 'info', message: 'The job has successfully completed', type: 'message' }],
    },
    checkpoints: {
      [RUNNING_JOB_ID]: [],
      [DONE_JOB_ID]: [checkpoint(LATE_STEP, LATE_LOSS), checkpoint(EARLY_STEP, EARLY_LOSS)],
    },
    accountJobs: {
      [ACCOUNT_ID]: [
        { provider_job_id: `ftjob-${RUNNING_JOB_ID}`, base_model: BASE_MODEL, status: 'running' },
        {
          provider_job_id: `ftjob-${DONE_JOB_ID}`,
          base_model: BASE_MODEL,
          status: 'succeeded',
          fine_tuned_model: TUNED_MODEL,
        },
        { provider_job_id: 'ftjob-elsewhere', base_model: 'gpt-4o-2024-08-06', status: 'failed', error: 'Invalid file' },
      ],
    },
    mood: 'ok',
    submitted: [],
  };
}

/** No jobs anywhere, on the same accounts. */
export const emptyTuningStore = (): TuningStore => ({
  jobs: [],
  events: {},
  checkpoints: {},
  accountJobs: { [ACCOUNT_ID]: [] },
  mood: 'ok',
  submitted: [],
});

/** The job `id` of `store`; a test or story naming one that isn't there is a mistake in it. */
export function jobOf(store: TuningStore, id: string): TuningJob {
  const found = store.jobs.find((row) => row.id === id);
  if (found === undefined) {
    throw new Error(`No job ${id} in the fixture`);
  }
  return found;
}

/** The provider instances and providers the shell reads, with one fine-tuning account the user may spend. */
export const ACCOUNTS = {
  providers: [
    { id: TUNING_PROVIDER_ID, name: 'openai_fine_tuning', friendly_name: 'OpenAI fine-tuning' },
    { id: 'prv-chat', name: 'openai', friendly_name: 'OpenAI' },
  ],
  instances: [
    { id: ACCOUNT_ID, name: 'Research account', provider_id: TUNING_PROVIDER_ID, created_at: FIXTURE_VERSION },
    { id: READ_ONLY_ACCOUNT_ID, name: 'Shared account', provider_id: TUNING_PROVIDER_ID, created_at: FIXTURE_VERSION },
    { id: 'inst-chat', name: 'Chat', provider_id: 'prv-chat', created_at: FIXTURE_VERSION },
  ],
};

/** The provider's answer for `mood`, as the server maps it (BLL_AI_Tuning.provider_answers); null when it answers. */
function providerFailure(mood: ProviderMood): Response | null {
  switch (mood) {
    case 'limited': {
      return HttpResponse.json({ detail: 'The provider is limiting this account’s requests' }, { status: HTTP_TOO_MANY });
    }
    case 'key-refused': {
      return HttpResponse.json({ detail: KEY_REFUSED }, { status: HTTP_BAD_GATEWAY });
    }
    case 'down': {
      return HttpResponse.json({ detail: 'The provider could not be reached or failed' }, { status: HTTP_BAD_GATEWAY });
    }
    case 'ok': {
      return null;
    }
  }
}

const SubmitSchema = z.object({
  provider_instance_id: z.string(),
  base_model: z.string(),
  training_data: z.string(),
  validation_data: z.string().optional(),
  suffix: z.string().optional(),
  n_epochs: z.number().int().optional(),
  batch_size: z.number().int().optional(),
  learning_rate_multiplier: z.number().optional(),
  seed: z.number().int().optional(),
});

const refuse = (status: number, detail: string): Response => HttpResponse.json({ detail }, { status });

/** One page of `rows`, newest first, after the row whose id is `after`. */
function page<T extends { id?: string | null | undefined }>(rows: readonly T[], request: Request, limit: number): Response {
  const query = new URL(request.url).searchParams;
  const after = query.get('after');
  const size = Number(query.get('limit') ?? limit);
  const start = after === null ? 0 : rows.findIndex((row) => row.id === after) + 1;
  return HttpResponse.json({ data: rows.slice(start, start + size), has_more: start + size < rows.length });
}

/** The fine-tuning routes over `store`, as the signed-in user sees them, with the accounts the shell reads. */
export function tuningHandlers(store: TuningStore = tuningFixture()): RequestHandler[] {
  let created = 0;
  const mine = (id: string | readonly string[] | undefined): TuningJob | undefined =>
    store.jobs.find((row) => row.id === id && row.user_id === ME_ID);
  /** A refresh or cancel: held to the version it sends, as the server holds a POST action. */
  const act = (request: Request, id: string | readonly string[] | undefined, change: Partial<TuningJob>): Response => {
    const current = mine(id);
    if (current === undefined) {
      return notFound();
    }
    const stale = request.headers.has('If-Match') ? refuseStale(request, current) : null;
    if (stale !== null) {
      return stale;
    }
    const failed = providerFailure(store.mood);
    if (failed !== null) {
      return failed;
    }
    const updated: TuningJob = { ...current, ...change, refreshed_at: versionStamp(), updated_at: versionStamp() };
    store.jobs = store.jobs.map((row) => (row.id === current.id ? updated : row));
    return HttpResponse.json(updated);
  };

  return [
    http.get('*/v1/provider', () => HttpResponse.json({ providers: ACCOUNTS.providers })),
    http.get('*/v1/provider/instance', () => HttpResponse.json({ provider_instances: ACCOUNTS.instances })),
    http.get(`*${TUNING_JOB_ENDPOINT}`, () =>
      HttpResponse.json({ tuning_jobs: store.jobs.filter((row) => row.user_id === ME_ID) }),
    ),
    http.post(`*${TUNING_JOB_ENDPOINT}/submit`, async ({ request }) => {
      const body = z.json().parse(await request.json());
      store.submitted.push(body);
      const draft = SubmitSchema.parse(body);
      if (draft.provider_instance_id === READ_ONLY_ACCOUNT_ID) {
        return refuse(HTTP_FORBIDDEN, 'Not authorized to use this account');
      }
      if (draft.training_data.trim() === '') {
        return refuse(HTTP_BAD_REQUEST, 'training_data is chat-format JSONL text');
      }
      const failed = providerFailure(store.mood);
      if (failed !== null) {
        return failed;
      }
      created += 1;
      const made = job(`job-${String(created)}`, 'validating_files', {
        provider_instance_id: draft.provider_instance_id,
        base_model: draft.base_model,
        suffix: draft.suffix ?? null,
        validation_file_id: draft.validation_data === undefined ? null : `file-v-${String(created)}`,
        hyperparameters: draft.n_epochs === undefined ? {} : { n_epochs: draft.n_epochs },
        created_at: versionStamp(),
      });
      store.jobs = [made, ...store.jobs];
      store.events[made.id] = [];
      store.checkpoints[made.id] = [];
      return HttpResponse.json(made);
    }),
    http.get(`*${TUNING_JOB_ENDPOINT}/account/:instanceId/jobs`, ({ params: { instanceId }, request }) => {
      if (instanceId === READ_ONLY_ACCOUNT_ID) {
        return refuse(HTTP_FORBIDDEN, 'Not authorized to use this account');
      }
      const listed = store.accountJobs[String(instanceId)];
      if (listed === undefined) {
        return notFound();
      }
      const rows = listed.map((row) => ({ ...row, id: row.provider_job_id }));
      return providerFailure(store.mood) ?? page(rows, request, PROVIDER_JOBS_PAGE);
    }),
    http.get(`*${TUNING_JOB_ENDPOINT}/:id`, ({ params: { id } }) => {
      const found = mine(id);
      return found === undefined ? notFound() : HttpResponse.json({ tuning_job: found });
    }),
    http.post(`*${TUNING_JOB_ENDPOINT}/:id/refresh`, ({ params: { id }, request }) => act(request, id, {})),
    http.post(`*${TUNING_JOB_ENDPOINT}/:id/cancel`, ({ params: { id }, request }) =>
      act(request, id, { status: 'cancelled', finished_at: versionStamp() }),
    ),
    http.get(`*${TUNING_JOB_ENDPOINT}/:id/events`, ({ params: { id }, request }) => {
      const found = mine(id);
      return found === undefined
        ? notFound()
        : (providerFailure(store.mood) ?? page(store.events[found.id] ?? [], request, EVENTS_PAGE));
    }),
    http.get(`*${TUNING_JOB_ENDPOINT}/:id/checkpoints`, ({ params: { id }, request }) => {
      const found = mine(id);
      return found === undefined
        ? notFound()
        : (providerFailure(store.mood) ?? page(store.checkpoints[found.id] ?? [], request, CHECKPOINTS_PAGE));
    }),
  ];
}
