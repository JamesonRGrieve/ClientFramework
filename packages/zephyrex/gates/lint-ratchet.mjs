#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ESLint warning ratchet: warnings against .eslint-warning-baseline (a plain number), which may
 * not rise; any error fails. `--update` rewrites the baseline.
 *
 * What is linted: `LINT_TARGET=src e2e` names it; by default everything, in ESLint runs of
 * `LINT_BATCH` workspace packages (default 4), with packages/zephyrex in a run of its own first,
 * then one for the rest; after zephyrex's, `LINT_JOBS` runs at a time (default 1; one with
 * LINT_CACHE). A run holds
 * a TypeScript program per tsconfig at once (the type-aware rules' projectService), so one run over the whole workspace passes V8's heap limit (2026-12-05: a worker
 * died at about 2 GB of heap after 978 s; 2026-12-07: the 32 extension packages in one run died
 * the same way). One run per package stays small but pays ESLint's start and a program build
 * each time, about 25 s even for a 17-file package. 2026-12-07, zc-lint2 (2 workers, 8G): one run
 * per package took 928 s, runs of 8 took 285 s with a peak of 3868 MB, both 130 warnings over
 * 1341 files. zephyrex runs alone because every other package's program already holds its
 * source, so its own is the largest. The counts are summed, so the baseline is the same number.
 * 2026-12-08, the dependency upgrade (ESLint 10.16, typescript-eslint 8.75): runs of 8 died at
 * V8's default 2240 MB heap (zc-deps5: 4 of 7 runs, 5.3 to 5.4 GB in the lane; one typescript-eslint
 * copy did not help, zc-deps6); with a 3072 MB heap they passed at 6.0 to 7.3 GB of the 8 GB lane.
 * So runs of 4, and each ESLint gets a 3072 MB heap (NODE_OPTIONS, which its workers inherit).
 * `LINT_CONCURRENCY` sets ESLint's workers per run: a number, `auto`, or `off` / `1` for one thread
 * (default 2: each worker holds its own program; at 4 the framework went past 8 GB, 2026-12-05).
 *
 * `LINT_CACHE=<dir>` (opt-in, for repeated light checks; never set it in a gate) keeps ESLint's
 * cache there. ESLint keys the cache on each file's own content, so a type-aware result that an
 * edit in another file would change is served stale: a gate's count must come from a cold run.
 */
import { globSync } from 'node:fs';
import {
  concurrencyFromEnv,
  fail,
  finding,
  jobsFromEnv,
  ratchet,
  requireFreshWorkspaceDists,
  runJsonReportAsync,
  runPool,
} from './ratchet.mjs';

const concurrency = concurrencyFromEnv('lint', 'LINT_CONCURRENCY', '2');
const cache =
  process.env.LINT_CACHE === undefined
    ? ''
    : `--cache --cache-strategy content --cache-location "${process.env.LINT_CACHE}/"`;
const packages = globSync('packages/*/package.json')
  .map((manifest) => manifest.slice(0, -'/package.json'.length))
  .sort();
const batch = Number(process.env.LINT_BATCH ?? '4');
if (!Number.isInteger(batch) || batch < 1) {
  fail('lint', [`FAIL: LINT_BATCH must be a whole number of packages, 1 or more (got ${process.env.LINT_BATCH}).`]);
}
const SOLO = 'packages/zephyrex';
const others = packages.filter((pkg) => pkg !== SOLO);
const batches = Array.from({ length: Math.ceil(others.length / batch) }, (_, i) =>
  others.slice(i * batch, (i + 1) * batch).join(' '),
);
// zephyrex runs first and always alone: its run peaks near 4 GB, and beside a batch of 8 the
// whole check reached 8043 MB of an 8 GB lane (zc-pool1, 2026-12-08). The rest go LINT_JOBS at a
// time (default 1).
const solo = process.env.LINT_TARGET === undefined && packages.includes(SOLO) ? [SOLO] : [];
const targets =
  process.env.LINT_TARGET !== undefined
    ? [process.env.LINT_TARGET]
    : [...batches, `. ${packages.length > 0 ? "--ignore-pattern 'packages/**'" : ''}`];
// A targeted lint (LINT_TARGET) is a light check and may run between compiles; the whole tree may not.
if (process.env.LINT_TARGET === undefined) {
  requireFreshWorkspaceDists('lint');
}

const lint = (target) =>
  runJsonReportAsync(
    'lint',
    `NODE_OPTIONS=--max-old-space-size=3072 ./node_modules/.bin/eslint --concurrency ${concurrency} ${cache} ${target} --format json --output-file {out}`,
  );
// ESLint keeps one cache file per directory, so runs that share LINT_CACHE go one at a time.
const jobs = cache === '' ? jobsFromEnv('lint', 'LINT_JOBS', 1) : 1;
const reports = [...(await runPool(solo, 1, lint)), ...(await runPool(targets, jobs, lint))];
const results = reports.flat();
// Each message as `path:line: rule: message`, split by severity (2 is an error, 1 a warning).
const messages = (severity) =>
  results.flatMap((result) =>
    (result.messages ?? [])
      .filter((message) => message.severity === severity)
      .map((message) => finding(result.filePath, message.line, `${message.ruleId ?? 'eslint'}: ${message.message}`)),
  );
const errors = messages(2);
if (errors.length > 0) {
  fail('lint', [
    `FAIL: eslint reported ${errors.length} error(s). Errors are not allowed.`,
    ...errors.slice(0, 100).map((line) => `  ${line}`),
    ...(errors.length > 100 ? [`  ... and ${errors.length - 100} more`] : []),
  ]);
}
const warnings = messages(1);
ratchet({
  name: 'lint',
  baseline: '.eslint-warning-baseline',
  current: warnings.length,
  what: 'eslint warnings',
  findings: warnings,
});
