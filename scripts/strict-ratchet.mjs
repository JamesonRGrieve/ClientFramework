#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Strict-mode ratchet: the source files with errors under the stricter tsconfig.strict.json
 * (node_modules excluded), against .strict-baseline (`{ failingFiles, totalErrors, strict }`).
 * failingFiles may not rise; at 0 the ratchet graduates to strict, and from then on any failing
 * file fails it, `--update` or not.
 */
import { ratchet, requireFreshWorkspaceDists, runTool, tscErrorLines } from '../packages/zephyrex/gates/ratchet.mjs';

requireFreshWorkspaceDists('strict');

// tsc diagnostic format: path/to/file.ts(line,col): error TSxxxx: message
const fileOf = (line) => /^([^()]+\.(?:ts|tsx|js|jsx))\(\d+,\d+\):/.exec(line)?.[1];
const errors = tscErrorLines(runTool('./node_modules/.bin/tsc --noEmit -p tsconfig.strict.json')).filter((line) => {
  const file = fileOf(line);
  return file !== undefined && !file.includes('node_modules');
});
ratchet({
  name: 'strict',
  baseline: '.strict-baseline',
  current: { failingFiles: new Set(errors.map(fileOf)).size, totalErrors: errors.length },
  keys: ['failingFiles'],
  ceiling: (current) => current.failingFiles === 0,
  what: 'strict-mode failing files',
  findings: { failingFiles: errors },
});
