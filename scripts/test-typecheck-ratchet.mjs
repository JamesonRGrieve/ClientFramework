#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Test and story typecheck ratchet: `tsc --noEmit -p tsconfig.test.json` errors against
 * .test-typecheck-baseline (a plain number), which may not rise. `--update` rewrites it.
 */
import { ratchet, requireFreshWorkspaceDists, runTool, tscErrorLines } from '../packages/zephyrex/gates/ratchet.mjs';

requireFreshWorkspaceDists('test-typecheck');

const errors = tscErrorLines(runTool('./node_modules/.bin/tsc --noEmit -p tsconfig.test.json'));
ratchet({
  name: 'test-typecheck',
  baseline: '.test-typecheck-baseline',
  current: errors.length,
  findings: errors,
  script: 'test:typecheck:ratchet',
  what: 'test tsc errors',
});
