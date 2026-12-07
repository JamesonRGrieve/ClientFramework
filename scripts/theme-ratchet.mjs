#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Ratchet for hard-coded colour and spacing literals in CSS: theme-coverage.mjs's counts (with
 * the list in .theme-coverage.json) against .theme-baseline (`{ colors, spacing }`); neither
 * may rise. `--update` rewrites the baseline.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ratchet } from '../packages/zephyrex/gates/ratchet.mjs';

const COVERAGE = resolve(process.cwd(), '.theme-coverage.json');
execFileSync(process.execPath, ['scripts/theme-coverage.mjs'], { stdio: 'ignore' });
const { colors, spacing, perFile = {} } = JSON.parse(readFileSync(COVERAGE, 'utf8'));
// Each file's count of the kind of literal that rose.
const perKind = (kind) =>
  Object.entries(perFile)
    .filter(([, counts]) => counts[kind] > 0)
    .map(([file, counts]) => `${file}: ${counts[kind]} ${kind} literal(s)`);
ratchet({
  name: 'theme',
  baseline: '.theme-baseline',
  current: { colors, spacing },
  keys: ['colors', 'spacing'],
  findings: { colors: perKind('colors'), spacing: perKind('spacing') },
  advice: `See ${COVERAGE}. Move literals into Tailwind v4 @theme tokens.`,
});
