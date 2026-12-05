#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ESLint warning ratchet: warnings against .eslint-warning-baseline (a plain number), which may
 * not rise; any error fails. `--update` rewrites the baseline.
 *
 * What is linted: `LINT_TARGET=src e2e` names it; by default everything, in one ESLint run per
 * workspace package and one for the rest. A single run over a workspace holds a TypeScript program
 * per tsconfig at once (the type-aware rules' projectService) and passed V8's heap limit on the
 * framework (2026-12-05: one worker died at about 2 GB of heap after 978 s); one run per package
 * frees each program before the next. The counts are summed, so the baseline is the same number.
 * `LINT_CONCURRENCY` sets ESLint's workers per run: a number, `auto`, or `off` / `1` for one thread
 * (default 2: each worker holds its own program; at 4 the framework went past 8 GB, 2026-12-05).
 *
 * `LINT_CACHE=<dir>` (opt-in, for repeated light checks; never set it in a gate) keeps ESLint's
 * cache there. ESLint keys the cache on each file's own content, so a type-aware result that an
 * edit in another file would change is served stale: a gate's count must come from a cold run.
 */
import { globSync } from 'node:fs';
import { concurrencyFromEnv, fail, ratchet, runJsonReport } from './ratchet.mjs';

const concurrency = concurrencyFromEnv('lint', 'LINT_CONCURRENCY', '2');
const cache =
  process.env.LINT_CACHE === undefined ? '' : `--cache --cache-strategy content --cache-location "${process.env.LINT_CACHE}/"`;
const packages = globSync('packages/*/package.json')
  .map((manifest) => manifest.slice(0, -'/package.json'.length))
  .sort();
const targets =
  process.env.LINT_TARGET !== undefined
    ? [process.env.LINT_TARGET]
    : [...packages, `. ${packages.length > 0 ? "--ignore-pattern 'packages/**'" : ''}`];

const results = targets.flatMap((target) =>
  runJsonReport(
    'lint',
    `./node_modules/.bin/eslint --concurrency ${concurrency} ${cache} ${target} --format json --output-file {out}`,
  ),
);
const sum = (field) => results.reduce((total, result) => total + result[field], 0);
const withErrors = results.filter((result) => result.errorCount > 0);
if (withErrors.length > 0) {
  fail('lint', [
    `FAIL: eslint reported ${sum('errorCount')} error(s). Errors are not allowed.`,
    ...withErrors.slice(0, 10).map((result) => `  ${result.filePath}: ${result.errorCount} error(s)`),
  ]);
}
ratchet({ name: 'lint', baseline: '.eslint-warning-baseline', current: sum('warningCount'), what: 'eslint warnings' });
