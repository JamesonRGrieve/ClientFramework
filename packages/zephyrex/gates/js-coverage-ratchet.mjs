#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Ratchet for non-TypeScript source files: js-coverage.mjs's count (it writes .js-coverage.json
 * with the list) against .js-coverage-baseline (a plain number, heading for 0). `--update`
 * rewrites the baseline.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ratchet, runTool } from './ratchet.mjs';

// The measuring script sits beside this one, wherever the gates are installed.
runTool(`node "${fileURLToPath(new URL('./js-coverage.mjs', import.meta.url))}"`);
const COVERAGE = resolve(process.cwd(), '.js-coverage.json');
const { count, files = [] } = JSON.parse(readFileSync(COVERAGE, 'utf8'));
ratchet({
  name: 'js-coverage',
  baseline: '.js-coverage-baseline',
  current: count,
  findings: files.map((file) => `${file}: not TypeScript`),
  what: 'non-TS files',
  advice: `Convert the new file(s) to .ts/.tsx before adding behaviour; the list is in ${COVERAGE}.`,
});
