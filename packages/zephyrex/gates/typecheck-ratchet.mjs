#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Type-check ratchet: `tsc --noEmit` errors against .tsc-error-baseline (a plain number), which
 * may not rise. `--update` rewrites the baseline.
 */
import { ratchet, runTool, tscErrorLines } from './ratchet.mjs';

const errors = tscErrorLines(runTool('./node_modules/.bin/tsc --noEmit --pretty false'));
if (errors.length > 0) {
  console.error(`---first 20 of ${errors.length} error lines---\n${errors.slice(0, 20).join('\n')}`);
}
ratchet({ name: 'typecheck', baseline: '.tsc-error-baseline', current: errors.length, what: 'tsc errors' });
