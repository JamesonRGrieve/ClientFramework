#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Symmetry ratchet: components missing a story and sources missing a test, from
 * coverage-symmetry.mjs (it writes .symmetry-coverage.json), against .symmetry-baseline
 * (`{ componentsMissingStories, sourcesMissingTests }`); neither may rise. `--update` rewrites it.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ratchet } from './ratchet.mjs';

// The measuring script sits beside this one, wherever the gates are installed.
execFileSync(process.execPath, [fileURLToPath(new URL('./coverage-symmetry.mjs', import.meta.url))], { stdio: 'inherit' });
const coverage = JSON.parse(readFileSync(resolve(process.cwd(), '.symmetry-coverage.json'), 'utf8'));
ratchet({
  name: 'symmetry',
  baseline: '.symmetry-baseline',
  current: {
    componentsMissingStories: coverage.componentsMissingStoriesCount,
    sourcesMissingTests: coverage.sourcesMissingTestsCount,
  },
  keys: ['componentsMissingStories', 'sourcesMissingTests'],
  findings: {
    componentsMissingStories: coverage.componentsMissingStories.map((file) => `${file}: no story`),
    sourcesMissingTests: coverage.sourcesMissingTests.map((file) => `${file}: no test`),
  },
  advice: 'Add the missing stories and tests, or if it is intended: pnpm symmetry:ratchet:update',
});
