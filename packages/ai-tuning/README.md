# @zephyrex/ai-tuning

Fine-tuning in a Zephyrex app: start a job on a provider account (OpenAI's fine-tuning API), follow
its events and checkpoints, and use the tuned model it names. It is the client half of the Zephyrex
server's `ai_tuning` extension.

## Install

```bash
pnpm add @zephyrex/ai-tuning
```

Peer dependencies: `zephyrex`, `@jgrieve/forms`, `next`, `react`, `swr` and `zod`.

## Use

```typescript
import { aiTuningExtension } from '@zephyrex/ai-tuning';

const config: ZephyrexConfig = { extensions: [aiTuningExtension] };
```

It adds these pages, and a **Fine-tuning** menu entry:

- `/tuning`: the user's jobs, a form to start one, and every job on a chosen account (jobs started
  elsewhere included).
- `/tuning/:jobId`: one job, read again from its provider on request, with a cancel while it runs, its
  events and its checkpoints.

An account is a provider instance of a fine-tuning provider (`openai_fine_tuning`) with its API key.
Seeing an account is not enough to use it: starting a job, or listing every job on it, takes use access.
A finished job's tuned model (and each checkpoint's) is used by naming it as an `ai` instance's model.

The jobs are read-only here: the server writes them on submit, refresh and cancel. Refresh and cancel
send the job's version as `If-Match`, so a job changed in another tab is shown again instead of acted on.

## Exports

- Extension and pages: `aiTuningExtension`, `TuningJobsPage`, `TuningJobPage`, and the paths
  `TUNING_PATH` and `tuningJobPagePath`.
- Data: `useTuningJobs`, `useTuningJob`, `useTuningAccounts`, `submitTuningJob`, `refreshTuningJob`,
  `cancelTuningJob`, the paged provider lists `jobEvents`, `jobCheckpoints` and `accountJobs` read with
  `useProviderPage`, `tuningProblem` (the provider's failures in words), `statusWords`, `isFinished`, and
  the zod schemas and types for each.

## License

AGPL-3.0-or-later
