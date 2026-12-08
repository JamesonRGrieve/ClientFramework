#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Compiles only the workspace packages whose dist/ is missing or older than their src/, the ones
 * the lint, type-coverage and tsc ratchets refuse to count against (staleWorkspaceDists). pnpm runs
 * them in dependency order, COMPILE_CONCURRENCY at a time (default 4: each is a tsc process). A
 * tree that is already built costs one walk of the packages' src/. `pnpm check` runs this first.
 */
import { execFileSync } from 'node:child_process';
import { staleWorkspaceDists } from '../packages/zephyrex/gates/ratchet.mjs';

const concurrency = process.env.COMPILE_CONCURRENCY ?? '4';
if (!/^[1-9]\d*$/.test(concurrency)) {
  console.error(`[compile:stale] COMPILE_CONCURRENCY must be a whole number, 1 or more; got "${concurrency}"`);
  process.exit(2);
}
const stale = staleWorkspaceDists();
if (stale.length === 0) {
  console.warn('[compile:stale] every workspace dist/ is current');
  process.exit(0);
}
console.warn(`[compile:stale] compiling ${stale.length}: ${stale.map((pkg) => pkg.dir).join(' ')}`);
execFileSync(
  'pnpm',
  ['-r', `--workspace-concurrency=${concurrency}`, ...stale.flatMap((pkg) => ['--filter', `./${pkg.dir}`]), 'compile'],
  { stdio: 'inherit' },
);
