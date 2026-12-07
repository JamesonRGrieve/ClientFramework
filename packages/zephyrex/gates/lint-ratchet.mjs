#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ESLint warning ratchet: warnings against .eslint-warning-baseline (a plain number), which may
 * not rise; any error fails. `--update` rewrites the baseline.
 *
 * What is linted: `LINT_TARGET=src e2e` names it; by default everything, in ESLint runs of
 * `LINT_BATCH` workspace packages (default 8), with packages/zephyrex in a run of its own, then
 * one for the rest. A run holds a TypeScript program per tsconfig at once (the type-aware rules'
 * projectService), so one run over the whole workspace passes V8's heap limit (2026-12-05: a worker
 * died at about 2 GB of heap after 978 s; 2026-12-07: the 32 extension packages in one run died
 * the same way). One run per package stays small but pays ESLint's start and a program build
 * each time, about 25 s even for a 17-file package. 2026-12-07, zc-lint2 (2 workers, 8G): one run
 * per package took 928 s, runs of 8 took 285 s with a peak of 3868 MB, both 130 warnings over
 * 1341 files. zephyrex runs alone because every other package's program already holds its
 * source, so its own is the largest. The counts are summed, so the baseline is the same number.
 * `LINT_CONCURRENCY` sets ESLint's workers per run: a number, `auto`, or `off` / `1` for one thread
 * (default 2: each worker holds its own program; at 4 the framework went past 8 GB, 2026-12-05).
 *
 * `LINT_CACHE=<dir>` (opt-in, for repeated light checks; never set it in a gate) keeps ESLint's
 * cache there. ESLint keys the cache on each file's own content, so a type-aware result that an
 * edit in another file would change is served stale: a gate's count must come from a cold run.
 */
import { globSync } from 'node:fs';
import { concurrencyFromEnv, fail, finding, ratchet, requireFreshWorkspaceDists, runJsonReport } from './ratchet.mjs';

const concurrency = concurrencyFromEnv('lint', 'LINT_CONCURRENCY', '2');
const cache =
  process.env.LINT_CACHE === undefined
    ? ''
    : `--cache --cache-strategy content --cache-location "${process.env.LINT_CACHE}/"`;
const packages = globSync('packages/*/package.json')
  .map((manifest) => manifest.slice(0, -'/package.json'.length))
  .sort();
const batch = Number(process.env.LINT_BATCH ?? '8');
if (!Number.isInteger(batch) || batch < 1) {
  fail('lint', [`FAIL: LINT_BATCH must be a whole number of packages, 1 or more (got ${process.env.LINT_BATCH}).`]);
}
const SOLO = 'packages/zephyrex';
const others = packages.filter((pkg) => pkg !== SOLO);
const batches = [
  ...Array.from({ length: Math.ceil(others.length / batch) }, (_, i) => others.slice(i * batch, (i + 1) * batch).join(' ')),
  ...(packages.includes(SOLO) ? [SOLO] : []),
];
const targets =
  process.env.LINT_TARGET !== undefined
    ? [process.env.LINT_TARGET]
    : [...batches, `. ${packages.length > 0 ? "--ignore-pattern 'packages/**'" : ''}`];
// A targeted lint (LINT_TARGET) is a light check and may run between compiles; the whole tree may not.
if (process.env.LINT_TARGET === undefined) {
  requireFreshWorkspaceDists('lint');
}

const results = targets.flatMap((target) =>
  runJsonReport(
    'lint',
    `./node_modules/.bin/eslint --concurrency ${concurrency} ${cache} ${target} --format json --output-file {out}`,
  ),
);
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
