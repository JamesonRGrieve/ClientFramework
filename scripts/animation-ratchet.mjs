#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Ratchet for animation usages across CSS and Tailwind v4 @theme tokens: animation-coverage.mjs's
 * count (the last line it prints; the list goes to .animation-coverage.json) against
 * .animation-baseline (a plain number), which may not rise. `--update` rewrites the baseline.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fail, ratchet } from '../packages/zephyrex/gates/ratchet.mjs';

const printed = execFileSync(process.execPath, ['scripts/animation-coverage.mjs'], { encoding: 'utf8' }).trim();
const current = Number(printed.split('\n').pop());
if (Number.isNaN(current)) {
  fail('animation', ['could not parse coverage output:', printed], 2);
}
const { perFile = {} } = JSON.parse(readFileSync('.animation-coverage.json', 'utf8'));
ratchet({
  name: 'animation',
  baseline: '.animation-baseline',
  current,
  what: 'animation usages',
  findings: Object.entries(perFile).map(([file, count]) => `${file}: ${count} animation usage(s)`),
  advice:
    'Prefer Tailwind v4 @theme tokens or tailwindcss-animate utilities over hand-rolled keyframes. See .animation-coverage.json.',
});
