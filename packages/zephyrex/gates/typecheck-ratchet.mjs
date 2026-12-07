#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Type-check ratchet: `tsc --noEmit` errors against .tsc-error-baseline (a plain number), which
 * may not rise. `--update` rewrites the baseline.
 */
import { ratchet, requireFreshWorkspaceDists, runTool, tscErrorLines } from './ratchet.mjs';

requireFreshWorkspaceDists('typecheck');

const errors = tscErrorLines(runTool('./node_modules/.bin/tsc --noEmit --pretty false'));
// tsc's own lines (`path(line,col): error TSxxxx: message`) are the findings.
ratchet({
  name: 'typecheck',
  baseline: '.tsc-error-baseline',
  current: errors.length,
  what: 'tsc errors',
  findings: errors,
});
